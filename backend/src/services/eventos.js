const env = require('../config/env');
const { query, transaction } = require('../config/db');
const midias = require('./midias');
const { fail, text, id, date, oneOf, audit, today } = require('./util');

const TIPOS = ['livre', 'contribuicao', 'colaborativo'];
const agoraHM = () => new Intl.DateTimeFormat('en-GB', { timeZone: env.timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());

/** Encerra eventos cuja data final (e check-out, se houver) já passou. Não toca em nada financeiro. */
async function encerrarVencidos() {
  const hoje = today();
  await query(`UPDATE eventos SET status = 'finalizado' WHERE status = 'aberto'
               AND (data_fim < ? OR (data_fim = ? AND checkout IS NOT NULL AND checkout <= ?))`, [hoje, hoje, agoraHM()]);
  await require('./caixa').varrer();
}

/** Último vencimento permitido: cinco dias antes do início. */
function limiteParcelas(dataInicio) {
  return new Date(Date.parse(`${dataInicio}T00:00:00Z`) - 5 * 86400000).toISOString().slice(0, 10);
}

const hora = (v, label) => {
  if (!v) return null;
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) fail(`${label} inválido.`);
  return v;
};
function parse(body) {
  const inicio = date(body.data_inicio, 'Data inicial');
  const fim = body.data_unica || !body.data_fim ? inicio : date(body.data_fim, 'Data final');
  if (!body.data_unica && !body.data_fim) fail('Informe a data final ou marque "data única".');
  if (fim < inicio) fail('A data final é anterior à inicial.');
  return [text(body.nome, 'nome do evento'), inicio, fim, hora(body.checkin, 'Check-in'), hora(body.checkout, 'Check-out'),
    text(body.descricao, 'Descrição', { max: 5000, required: false }), text(body.regras, 'Regras', { max: 5000, required: false }),
    oneOf(body.tipo, TIPOS, 'Tipo de evento')];
}

const comCapa = `SELECT e.*, (SELECT i.midia_id FROM evento_imagens i WHERE i.evento_id = e.id ORDER BY i.ordem LIMIT 1) AS capa_id FROM eventos e`;

async function listar() {
  await encerrarVencidos();
  return query(`${comCapa} ORDER BY e.data_inicio, e.id`);
}

async function obter(eventoId) {
  await encerrarVencidos();
  const [e] = await query(`${comCapa} WHERE e.id = ?`, [eventoId]);
  if (!e) fail('Evento não encontrado.', 404);
  const imagens = await query('SELECT midia_id FROM evento_imagens WHERE evento_id = ? ORDER BY ordem', [eventoId]);
  const itens = await query('SELECT * FROM evento_itens WHERE evento_id = ? ORDER BY ordem, id', [eventoId]);
  const fotos = await query(
    `SELECT g.item_id, g.midia_id FROM item_imagens g JOIN evento_itens i ON i.id = g.item_id WHERE i.evento_id = ? ORDER BY g.ordem`, [eventoId]);
  return { ...e, limite_parcelas: limiteParcelas(e.data_inicio), imagens: imagens.map((i) => i.midia_id),
    itens: itens.map((i) => ({ ...i, imagens: fotos.filter((f) => f.item_id === i.id).map((f) => f.midia_id) })) };
}

async function criar(user, body) {
  const v = parse(body);
  const r = await transaction(async (q) => {
    const res = await q(`INSERT INTO eventos (nome, data_inicio, data_fim, checkin, checkout, descricao, regras, tipo, criado_por)
                         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, [...v, user.id]);
    await audit(q, user, 'criar', 'evento', res.insertId, { nome: v[0], tipo: v[7] });
    return res;
  });
  await encerrarVencidos();
  return { id: r.insertId };
}

async function editar(user, eventoId, body) {
  const v = parse(body);
  await transaction(async (q) => {
    const [old] = await q('SELECT nome, data_inicio, data_fim, tipo, status FROM eventos WHERE id = ? FOR UPDATE', [eventoId]);
    if (!old) fail('Evento não encontrado.', 404);
    if (old.tipo === 'contribuicao' && v[7] !== 'contribuicao') {
      const c = await q('SELECT id FROM cobrancas WHERE evento_id = ?', [eventoId]);
      if (c.length) fail('Este evento já tem cobranças; o tipo não pode mudar.', 409);
    }
    if (v[1] !== old.data_inicio) {
      const fora = await q(`SELECT pa.id FROM parcelas pa JOIN cobrancas c ON c.id = pa.cobranca_id
                            WHERE c.evento_id = ? AND pa.cancelada_em IS NULL AND pa.vencimento > ?`, [eventoId, limiteParcelas(v[1])]);
      if (fora.length) fail('Há parcelas que venceriam depois do novo limite (5 dias antes). Ajuste os vencimentos antes.', 409);
    }
    await q(`UPDATE eventos SET nome = ?, data_inicio = ?, data_fim = ?, checkin = ?, checkout = ?, descricao = ?, regras = ?, tipo = ?,
             financeiro_em = CASE WHEN ? = 'contribuicao' THEN financeiro_em ELSE NULL END WHERE id = ?`, [...v, v[7], eventoId]);
    await audit(q, user, 'editar', 'evento', eventoId, { antes: old, depois: { nome: v[0], data_inicio: v[1], data_fim: v[2], tipo: v[7] } });
  });
  await encerrarVencidos();
  return { ok: true };
}

async function mudarStatus(user, eventoId, status) {
  oneOf(status, ['aberto', 'finalizado'], 'Status');
  await transaction(async (q) => {
    const [e] = await q('SELECT data_fim, checkout FROM eventos WHERE id = ? FOR UPDATE', [eventoId]);
    if (!e) fail('Evento não encontrado.', 404);
    if (status === 'aberto' && (e.data_fim < today() || (e.data_fim === today() && e.checkout && e.checkout <= agoraHM()))) {
      fail('A data final já passou. Para reabrir, altere a data do evento.', 409);
    }
    await q(`UPDATE eventos SET status = ?${status === 'aberto' ? ', saldo_transferido = 0' : ''} WHERE id = ?`, [status, eventoId]);
    await audit(q, user, status === 'aberto' ? 'reabrir' : 'finalizar', 'evento', eventoId);
  });
  await require('./caixa').varrer();
  return { ok: true };
}

/** Só exclui evento sem nenhuma movimentação financeira (inclusive cancelada). */
async function excluir(user, eventoId) {
  const antigos = await transaction(async (q) => {
    const [e] = await q('SELECT nome FROM eventos WHERE id = ? FOR UPDATE', [eventoId]);
    if (!e) fail('Evento não encontrado.', 404);
    const c = await q('SELECT id FROM cobrancas WHERE evento_id = ?', [eventoId]);
    const d = await q('SELECT id FROM despesas WHERE evento_id = ?', [eventoId]);
    if (c.length || d.length) fail('Este evento tem registros financeiros e não pode ser excluído. Finalize-o.', 409);
    const m = await q(`SELECT midia_id FROM evento_imagens WHERE evento_id = ? UNION
                       SELECT g.midia_id FROM item_imagens g JOIN evento_itens i ON i.id = g.item_id WHERE i.evento_id = ?`, [eventoId, eventoId]);
    await q('DELETE FROM item_imagens WHERE item_id IN (SELECT id FROM evento_itens WHERE evento_id = ?)', [eventoId]);
    await q('DELETE FROM evento_itens WHERE evento_id = ?', [eventoId]);
    await q('DELETE FROM evento_imagens WHERE evento_id = ?', [eventoId]);
    await q('DELETE FROM eventos WHERE id = ?', [eventoId]);
    await audit(q, user, 'excluir', 'evento', eventoId, { nome: e.nome });
    return m.map((x) => x.midia_id);
  });
  await midias.limpar(antigos);
  return { ok: true };
}

/** Habilita o financeiro do evento; repetir a ação não duplica nada. */
async function habilitarFinanceiro(user, eventoId) {
  await transaction(async (q) => {
    const [e] = await q('SELECT tipo, financeiro_em FROM eventos WHERE id = ? FOR UPDATE', [eventoId]);
    if (!e) fail('Evento não encontrado.', 404);
    if (e.tipo !== 'contribuicao') fail('Só eventos que exigem contribuição têm financeiro.', 409);
    if (e.financeiro_em) return;
    await q('UPDATE eventos SET financeiro_em = CURRENT_TIMESTAMP WHERE id = ?', [eventoId]);
    await audit(q, user, 'habilitar_financeiro', 'evento', eventoId);
  });
  return { ok: true };
}

/** Substitui a lista ordenada de imagens (serve para adicionar, remover e reordenar). */
async function trocarImagens(q, user, tabela, coluna, donoId, lista) {
  if (!Array.isArray(lista) || lista.length > 30) fail('Máximo de 30 imagens.');
  const novas = lista.map((m) => id(m, 'Imagem'));
  if (new Set(novas).size !== novas.length) fail('Imagem repetida.');
  const atuais = (await q(`SELECT midia_id FROM ${tabela} WHERE ${coluna} = ?`, [donoId])).map((r) => r.midia_id);
  for (const m of novas.filter((x) => !atuais.includes(x))) {
    const [row] = await q('SELECT mime, enviado_por FROM midias WHERE id = ?', [m]);
    if (!row || row.enviado_por !== user.id || !row.mime.startsWith('image/')) fail('Imagem inválida.');
  }
  await q(`DELETE FROM ${tabela} WHERE ${coluna} = ?`, [donoId]);
  for (let i = 0; i < novas.length; i += 1) await q(`INSERT INTO ${tabela} (${coluna}, midia_id, ordem) VALUES (?, ?, ?)`, [donoId, novas[i], i]);
  return atuais.filter((x) => !novas.includes(x));
}

async function imagens(user, eventoId, lista) {
  const sobras = await transaction(async (q) => {
    const [e] = await q('SELECT id FROM eventos WHERE id = ? FOR UPDATE', [eventoId]);
    if (!e) fail('Evento não encontrado.', 404);
    return trocarImagens(q, user, 'evento_imagens', 'evento_id', eventoId, lista);
  });
  await midias.limpar(sobras);
  return { ok: true };
}

async function salvarItem(user, eventoId, itemId, body) {
  const v = [text(body.titulo, 'título'), text(body.texto, 'Texto', { max: 5000, required: false }),
    body.dia ? date(body.dia, 'Dia') : null, text(body.horario, 'Horário', { max: 30, required: false })];
  const r = await transaction(async (q) => {
    let alvo = itemId;
    if (itemId) {
      const [i] = await q('SELECT evento_id FROM evento_itens WHERE id = ? FOR UPDATE', [itemId]);
      if (!i) fail('Item não encontrado.', 404);
      await q('UPDATE evento_itens SET titulo = ?, texto = ?, dia = ?, horario = ? WHERE id = ?', [...v, itemId]);
    } else {
      const [e] = await q('SELECT id FROM eventos WHERE id = ? FOR UPDATE', [eventoId]);
      if (!e) fail('Evento não encontrado.', 404);
      const [m] = await q('SELECT COALESCE(MAX(ordem), 0) + 1 AS prox FROM evento_itens WHERE evento_id = ?', [eventoId]);
      alvo = (await q('INSERT INTO evento_itens (evento_id, titulo, texto, dia, horario, ordem) VALUES (?, ?, ?, ?, ?, ?)',
        [eventoId, ...v, Number(m.prox)])).insertId;
    }
    const sobras = await trocarImagens(q, user, 'item_imagens', 'item_id', alvo, body.imagens || []);
    await audit(q, user, itemId ? 'editar' : 'criar', 'item_cronograma', alvo, { titulo: v[0] });
    return { alvo, sobras };
  });
  await midias.limpar(r.sobras);
  return { id: r.alvo };
}

async function excluirItem(user, itemId) {
  const sobras = await transaction(async (q) => {
    const m = await q('SELECT midia_id FROM item_imagens WHERE item_id = ?', [itemId]);
    await q('DELETE FROM item_imagens WHERE item_id = ?', [itemId]);
    const r = await q('DELETE FROM evento_itens WHERE id = ?', [itemId]);
    if (!r.affectedRows) fail('Item não encontrado.', 404);
    await audit(q, user, 'excluir', 'item_cronograma', itemId);
    return m.map((x) => x.midia_id);
  });
  await midias.limpar(sobras);
  return { ok: true };
}

async function ordenarItens(user, eventoId, ids) {
  if (!Array.isArray(ids)) fail('Ordem inválida.');
  await transaction(async (q) => {
    const atuais = (await q('SELECT id FROM evento_itens WHERE evento_id = ? FOR UPDATE', [eventoId])).map((r) => r.id);
    const novos = ids.map((i) => id(i));
    if (novos.length !== atuais.length || atuais.some((a) => !novos.includes(a))) fail('O cronograma mudou. Atualize a tela.', 409);
    for (let i = 0; i < novos.length; i += 1) await q('UPDATE evento_itens SET ordem = ? WHERE id = ?', [i + 1, novos[i]]);
  });
  return { ok: true };
}

module.exports = { listar, obter, criar, editar, mudarStatus, excluir, habilitarFinanceiro, imagens, salvarItem, excluirItem, ordenarItens, encerrarVencidos, limiteParcelas };
