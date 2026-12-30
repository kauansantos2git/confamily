const { query, transaction } = require('../config/db');
const { limiteParcelas } = require('./eventos');
const { fail, text, id, cents, date, oneOf, splitCents, addMonths, audit, today } = require('./util');

const FORMAS = ['pix', 'dinheiro', 'cartao', 'transferencia'];
const SIGNED = "CASE WHEN tipo = 'estorno' THEN -CAST(valor_centavos AS SIGNED) ELSE CAST(valor_centavos AS SIGNED) END";

function key(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9-]{16,64}$/.test(value)) fail('Requisição inválida. Recarregue a página.');
  return value;
}

/** Parcelas com saldo e situação calculados. `ids` limita aos participantes informados. */
async function parcelas(ids) {
  const where = ids ? `WHERE pa.participante_id IN (${ids.map(() => '?').join(',')})` : '';
  const rows = await query(
    `SELECT pa.id, pa.cobranca_id, c.evento_id, ev.nome AS evento, COALESCE(NULLIF(c.descricao, ''), 'Cobrança') AS descricao,
            COALESCE(cp.num_parcelas, c.num_parcelas) AS num_parcelas, pa.numero, pa.valor_centavos, pa.vencimento,
            pa.cancelada_em, pa.motivo_cancelamento, pa.participante_id, p.nome_completo AS participante,
            pa.pagante_id, g.nome_completo AS pagante, COALESCE(t.pago, 0) AS pago_centavos
     FROM parcelas pa
     JOIN cobrancas c ON c.id = pa.cobranca_id
     LEFT JOIN eventos ev ON ev.id = c.evento_id
     LEFT JOIN cobranca_pessoas cp ON cp.cobranca_id = pa.cobranca_id AND cp.participante_id = pa.participante_id
     JOIN participantes p ON p.id = pa.participante_id
     JOIN participantes g ON g.id = pa.pagante_id
     LEFT JOIN (SELECT parcela_id, SUM(${SIGNED}) AS pago FROM pagamentos GROUP BY parcela_id) t ON t.parcela_id = pa.id
     ${where} ORDER BY pa.vencimento, p.nome_completo, pa.numero`, ids || []);
  const now = today();
  return rows.map((r) => {
    const pago = Number(r.pago_centavos);
    const saldo = r.cancelada_em ? 0 : r.valor_centavos - pago;
    let status = 'aberta';
    if (r.cancelada_em) status = 'cancelada';
    else if (saldo <= 0) status = 'paga';
    else if (r.vencimento < now) status = 'atrasada';
    return { ...r, pago_centavos: pago, saldo_centavos: saldo, status };
  });
}

/** Trava o evento e devolve o limite de vencimento; só eventos com financeiro habilitado recebem cobranças. */
async function prazoDoEvento(q, eventoId) {
  const [e] = await q('SELECT data_inicio, tipo, financeiro_em FROM eventos WHERE id = ? FOR UPDATE', [eventoId]);
  if (!e) fail('Evento não encontrado.', 404);
  if (e.tipo !== 'contribuicao' || !e.financeiro_em) fail('Este evento não tem financeiro habilitado.', 409);
  return limiteParcelas(e.data_inicio);
}
const br = (iso) => iso.split('-').reverse().join('/');
function dentroDoPrazo(primeiro, n, limite) {
  if (today() > limite) fail(`O prazo para parcelamento deste evento terminou em ${br(limite)}.`, 409);
  if (addMonths(primeiro, n - 1) > limite) fail(`Há vencimento depois do limite de ${br(limite)}. Reduza as parcelas ou antecipe o primeiro vencimento.`, 409);
}

/**
 * body: { descricao?, permite_parcelamento, vencimento, chave, itens: [{participante_id, valor_centavos}] }
 * Não gera parcelas: elas nascem quando o pagante escolhe (services/escolhas.js).
 */
async function criarCobranca(user, body) {
  if (!body.evento_id) fail('Escolha o evento da cobrança.');
  const eventoId = id(body.evento_id, 'Evento');
  const descricao = text(body.descricao, 'Descrição', { required: false }) || '';
  const permite = body.permite_parcelamento === true ? 1 : 0;
  const primeiro = date(body.vencimento, 'Vencimento');
  const chave = key(body.chave);
  if (!Array.isArray(body.itens) || !body.itens.length || body.itens.length > 500) fail('Selecione os participantes.');
  const itens = body.itens.map((i) => ({ pid: id(i && i.participante_id, 'Participante'), valor: cents(i.valor_centavos) }));
  if (new Set(itens.map((i) => i.pid)).size !== itens.length) fail('Há participante repetido.');

  return transaction(async (q) => {
    dentroDoPrazo(primeiro, 1, await prazoDoEvento(q, eventoId));
    const repetida = await q('SELECT id FROM cobrancas WHERE chave_idempotencia = ?', [chave]);
    if (repetida.length) fail('Esta cobrança já foi criada.', 409);
    const c = await q(`INSERT INTO cobrancas (descricao, chave_idempotencia, criado_por, evento_id, modo_escolha, permite_parcelamento, primeiro_vencimento)
                       VALUES (?, ?, ?, ?, 1, ?, ?)`, [descricao, chave, user.id, eventoId, permite, primeiro]);
    for (const item of [...itens].sort((a, b) => a.pid - b.pid)) {
      const [p] = await q('SELECT situacao FROM participantes WHERE id = ? FOR UPDATE', [item.pid]);
      if (!p || p.situacao !== 'ativo') fail('Há participante inexistente ou inativo.');
      await q('INSERT INTO cobranca_pessoas (cobranca_id, participante_id, valor_centavos) VALUES (?, ?, ?)', [c.insertId, item.pid, item.valor]);
    }
    await audit(q, user, 'criar', 'cobranca', c.insertId, { descricao, permite_parcelamento: permite, evento_id: eventoId, itens });
    return { id: c.insertId };
  });
}

async function paidOf(q, parcelaId) {
  const [t] = await q(`SELECT COALESCE(SUM(${SIGNED}), 0) AS pago FROM pagamentos WHERE parcela_id = ?`, [parcelaId]);
  return Number(t.pago);
}

async function cancelarParcela(user, parcelaId, motivo) {
  const why = text(motivo, 'motivo', { max: 300 });
  return transaction(async (q) => {
    const [p] = await q('SELECT cancelada_em FROM parcelas WHERE id = ? FOR UPDATE', [parcelaId]);
    if (!p) fail('Parcela não encontrada.', 404);
    if (p.cancelada_em) fail('Parcela já cancelada.', 409);
    if (await paidOf(q, parcelaId) > 0) fail('Há pagamento nesta parcela. Estorne antes de cancelar.', 409);
    await q('UPDATE parcelas SET cancelada_em = CURRENT_TIMESTAMP, cancelada_por = ?, motivo_cancelamento = ? WHERE id = ?',
      [user.id, why, parcelaId]);
    await audit(q, user, 'cancelar', 'parcela', parcelaId, { motivo: why });
    return { ok: true };
  });
}

async function registrarPagamento(user, body) {
  const parcelaId = id(body.parcela_id, 'Parcela');
  const valor = cents(body.valor_centavos);
  const data = date(body.data_pagamento, 'Data do pagamento');
  if (data > today()) fail('A data do pagamento não pode ser futura.');
  const forma = oneOf(body.forma, FORMAS, 'Forma de pagamento');
  const obs = text(body.observacao, 'Observação', { max: 300, required: false });
  const chave = key(body.chave);
  return transaction(async (q) => {
    // FOR UPDATE: duas pessoas registrando ao mesmo tempo são atendidas uma de cada vez.
    const [p] = await q('SELECT participante_id, pagante_id, valor_centavos, cancelada_em FROM parcelas WHERE id = ? FOR UPDATE', [parcelaId]);
    if (!p) fail('Parcela não encontrada.', 404);
    if (p.cancelada_em) fail('Parcela cancelada.', 409);
    const saldo = p.valor_centavos - await paidOf(q, parcelaId);
    if (valor > saldo) fail('O valor é maior que o saldo da parcela.', 409);
    const r = await q(`INSERT INTO pagamentos (parcela_id, participante_id, pagante_id, valor_centavos, data_pagamento,
                       forma, observacao, chave_idempotencia, registrado_por) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [parcelaId, p.participante_id, p.pagante_id, valor, data, forma, obs, chave, user.id]);
    await audit(q, user, 'registrar', 'pagamento', r.insertId, { parcela_id: parcelaId, valor_centavos: valor });
    return { id: r.insertId };
  });
}

async function estornar(user, pagamentoId, motivo) {
  const why = text(motivo, 'motivo', { max: 300 });
  return transaction(async (q) => {
    const [ref] = await q('SELECT parcela_id FROM pagamentos WHERE id = ?', [pagamentoId]);
    if (!ref) fail('Pagamento não encontrado.', 404);
    await q('SELECT id FROM parcelas WHERE id = ? FOR UPDATE', [ref.parcela_id]);
    const [o] = await q('SELECT * FROM pagamentos WHERE id = ?', [pagamentoId]);
    if (o.tipo === 'estorno') fail('Um estorno não pode ser estornado. Registre um novo pagamento.', 409);
    const done = await q('SELECT id FROM pagamentos WHERE estorno_de_id = ?', [pagamentoId]);
    if (done.length) fail('Este pagamento já foi estornado.', 409);
    const r = await q(`INSERT INTO pagamentos (parcela_id, participante_id, pagante_id, tipo, valor_centavos, data_pagamento,
                       forma, observacao, estorno_de_id, chave_idempotencia, registrado_por)
                       VALUES (?, ?, ?, 'estorno', ?, ?, ?, ?, ?, ?, ?)`,
      [o.parcela_id, o.participante_id, o.pagante_id, o.valor_centavos, today(), o.forma, why, o.id, `estorno-${o.id}`, user.id]);
    // O saldo reaberto é cobrado de quem responde pela pessoa agora.
    const [resp] = await q('SELECT pagante_id FROM responsaveis WHERE dependente_id = ? AND fim_em IS NULL', [o.participante_id]);
    await q('UPDATE parcelas SET pagante_id = ? WHERE id = ?', [resp ? resp.pagante_id : o.participante_id, o.parcela_id]);
    await audit(q, user, 'estornar', 'pagamento', o.id, { motivo: why });
    return { id: r.insertId };
  });
}

/** Recebimento de várias parcelas de uma pessoa: grava tudo ou nada. */
async function registrarLote(user, body) {
  const pessoa = id(body.participante_id, 'Participante');
  const data = date(body.data_pagamento, 'Data do pagamento');
  if (data > today()) fail('A data do pagamento não pode ser futura.');
  const forma = oneOf(body.forma, FORMAS, 'Forma de pagamento');
  const obs = text(body.observacao, 'Observação', { max: 300, required: false });
  const chave = key(body.chave);
  if (!Array.isArray(body.itens) || !body.itens.length || body.itens.length > 100) fail('Selecione ao menos uma parcela.');
  const itens = body.itens.map((i) => ({ parcela: id(i && i.parcela_id, 'Parcela'), valor: cents(i.valor_centavos) }))
    .sort((a, b) => a.parcela - b.parcela); // ordem fixa de bloqueio evita impasses
  if (new Set(itens.map((i) => i.parcela)).size !== itens.length) fail('Há parcela repetida.');
  return transaction(async (q) => {
    const done = await q('SELECT id FROM pagamentos WHERE lote = ?', [chave]);
    if (done.length) fail('Este recebimento já foi registrado.', 409);
    const eventos = new Set();
    for (const item of itens) {
      const [ev] = await q('SELECT c.evento_id FROM parcelas pa JOIN cobrancas c ON c.id = pa.cobranca_id WHERE pa.id = ?', [item.parcela]);
      eventos.add(ev ? ev.evento_id : -1);
      if (eventos.size > 1) fail('Um recebimento não pode misturar parcelas de eventos diferentes.', 409);
      const [p] = await q('SELECT participante_id, pagante_id, valor_centavos, cancelada_em FROM parcelas WHERE id = ? FOR UPDATE', [item.parcela]);
      if (!p || p.participante_id !== pessoa) fail('Há parcela que não pertence a essa pessoa.');
      if (p.cancelada_em) fail('Há parcela cancelada na seleção.', 409);
      if (item.valor > p.valor_centavos - await paidOf(q, item.parcela)) fail('Um dos valores é maior que o saldo da parcela. Atualize a tela.', 409);
      const r = await q(`INSERT INTO pagamentos (parcela_id, participante_id, pagante_id, valor_centavos, data_pagamento,
                         forma, observacao, chave_idempotencia, registrado_por, lote) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [item.parcela, pessoa, p.pagante_id, item.valor, data, forma, obs, `${chave.slice(0, 50)}-${item.parcela}`, user.id, chave]);
      await audit(q, user, 'registrar', 'pagamento', r.insertId, { parcela_id: item.parcela, valor_centavos: item.valor, lote: chave });
    }
    return { total: itens.reduce((s, i) => s + i.valor, 0), parcelas: itens.length };
  });
}

async function editarDespesa(user, despesaId, body) {
  const why = text(body.motivo, 'motivo da alteração', { max: 300 });
  const depois = {
    descricao: text(body.descricao, 'descrição'), categoria: text(body.categoria, 'categoria', { max: 60 }),
    valor_centavos: cents(body.valor_centavos), data_despesa: date(body.data_despesa),
    observacoes: text(body.observacoes, 'Observações', { max: 500, required: false }),
  };
  depois.evento_id = await eventoDaDespesa(body);
  return transaction(async (q) => {
    const [d] = await q('SELECT descricao, categoria, valor_centavos, data_despesa, observacoes, evento_id, cancelada_em FROM despesas WHERE id = ? FOR UPDATE', [despesaId]);
    if (!d) fail('Despesa não encontrada.', 404);
    if (d.cancelada_em) fail('Despesa cancelada não pode ser editada.', 409);
    await q(`UPDATE despesas SET descricao = ?, categoria = ?, valor_centavos = ?, data_despesa = ?, observacoes = ?, evento_id = ? WHERE id = ?`,
      [...Object.values(depois), despesaId]);
    const { cancelada_em: _, ...antes } = d;
    await audit(q, user, 'editar', 'despesa', despesaId, { motivo: why, antes, depois });
    return { ok: true };
  });
}

async function editarParcela(user, parcelaId, body) {
  const why = text(body.motivo, 'motivo da alteração', { max: 300 });
  const valor = cents(body.valor_centavos);
  const vencimento = date(body.vencimento, 'Vencimento');
  return transaction(async (q) => {
    const [p] = await q('SELECT participante_id, pagante_id, valor_centavos, vencimento, cancelada_em FROM parcelas WHERE id = ? FOR UPDATE', [parcelaId]);
    if (!p) fail('Parcela não encontrada.', 404);
    if (p.cancelada_em) fail('Parcela cancelada não pode ser editada.', 409);
    const [ev] = await q(`SELECT e.data_inicio FROM parcelas pa JOIN cobrancas c ON c.id = pa.cobranca_id
                          JOIN eventos e ON e.id = c.evento_id WHERE pa.id = ?`, [parcelaId]);
    if (ev && vencimento !== p.vencimento && vencimento > limiteParcelas(ev.data_inicio)) {
      fail(`O vencimento não pode passar de ${br(limiteParcelas(ev.data_inicio))} (5 dias antes do evento).`, 409);
    }
    const pago = await paidOf(q, parcelaId);
    if (valor < pago) fail('O valor não pode ficar menor que o já pago. Estorne antes.', 409);
    let pagante = p.pagante_id;
    if (pago >= p.valor_centavos && valor > pago) { // reaberta: cobra de quem responde hoje
      const [r] = await q('SELECT pagante_id FROM responsaveis WHERE dependente_id = ? AND fim_em IS NULL', [p.participante_id]);
      pagante = r ? r.pagante_id : p.participante_id;
    }
    await q('UPDATE parcelas SET valor_centavos = ?, vencimento = ?, pagante_id = ? WHERE id = ?', [valor, vencimento, pagante, parcelaId]);
    await audit(q, user, 'editar', 'parcela', parcelaId,
      { motivo: why, antes: { valor_centavos: p.valor_centavos, vencimento: p.vencimento }, depois: { valor_centavos: valor, vencimento } });
    return { ok: true };
  });
}

/** Descrição e participantes da cobrança. Quem tem pagamento não pode ser removido. */
async function editarCobranca(user, cobrancaId, body) {
  const why = text(body.motivo, 'motivo da alteração', { max: 300 });
  const descricao = text(body.descricao, 'Descrição', { required: false }) || '';
  const add = (Array.isArray(body.adicionar) ? body.adicionar : [])
    .map((i) => ({ pid: id(i && i.participante_id, 'Participante'), valor: cents(i.valor_centavos) }));
  const remove = (Array.isArray(body.remover) ? body.remover : []).map((i) => id(i, 'Participante'));
  return transaction(async (q) => {
    const [c] = await q('SELECT descricao, num_parcelas, evento_id, modo_escolha FROM cobrancas WHERE id = ? FOR UPDATE', [cobrancaId]);
    if (!c) fail('Cobrança não encontrada.', 404);
    const primeiro = add.length && !c.modo_escolha ? date(body.vencimento, 'Primeiro vencimento dos novos') : null;
    if (add.length) {
      if (!c.evento_id) fail('Vincule a cobrança a um evento antes de adicionar pessoas.', 409);
      const limite = await prazoDoEvento(q, c.evento_id);
      dentroDoPrazo(primeiro || today(), c.modo_escolha ? 1 : c.num_parcelas, limite);
    }
    await q('UPDATE cobrancas SET descricao = ? WHERE id = ?', [descricao, cobrancaId]);
    for (const pid of remove) {
      const rows = await q('SELECT id, cancelada_em FROM parcelas WHERE cobranca_id = ? AND participante_id = ? FOR UPDATE', [cobrancaId, pid]);
      for (const row of rows.filter((r) => !r.cancelada_em)) {
        if (await paidOf(q, row.id) > 0) fail('Há pagamento de uma pessoa removida. Estorne antes.', 409);
        await q('UPDATE parcelas SET cancelada_em = CURRENT_TIMESTAMP, cancelada_por = ?, motivo_cancelamento = ? WHERE id = ?', [user.id, why, row.id]);
      }
      await q('UPDATE cobranca_pessoas SET cancelada_em = CURRENT_TIMESTAMP WHERE cobranca_id = ? AND participante_id = ?', [cobrancaId, pid]);
    }
    for (const item of add) {
      const [p] = await q('SELECT situacao FROM participantes WHERE id = ? FOR UPDATE', [item.pid]);
      if (!p || p.situacao !== 'ativo') fail('Há participante inexistente ou inativo.');
      const old = await q('SELECT id FROM parcelas WHERE cobranca_id = ? AND participante_id = ?', [cobrancaId, item.pid]);
      old.push(...await q('SELECT participante_id FROM cobranca_pessoas WHERE cobranca_id = ? AND participante_id = ?', [cobrancaId, item.pid]));
      if (old.length) fail('Há pessoa que já fez parte desta cobrança. Crie uma nova cobrança para ela.', 409);
      if (c.modo_escolha) {
        await q('INSERT INTO cobranca_pessoas (cobranca_id, participante_id, valor_centavos) VALUES (?, ?, ?)', [cobrancaId, item.pid, item.valor]);
        continue;
      }
      if (item.valor < c.num_parcelas) fail('Valor pequeno demais para o número de parcelas.');
      const [r] = await q('SELECT pagante_id FROM responsaveis WHERE dependente_id = ? AND fim_em IS NULL', [item.pid]);
      const valores = splitCents(item.valor, c.num_parcelas);
      for (let i = 0; i < c.num_parcelas; i += 1) {
        await q('INSERT INTO parcelas (cobranca_id, participante_id, pagante_id, numero, valor_centavos, vencimento) VALUES (?, ?, ?, ?, ?, ?)',
          [cobrancaId, item.pid, r ? r.pagante_id : item.pid, i + 1, valores[i], addMonths(primeiro, i)]);
      }
    }
    await audit(q, user, 'editar', 'cobranca', cobrancaId,
      { motivo: why, antes: { descricao: c.descricao }, depois: { descricao }, adicionados: add, removidos: remove });
    return { ok: true };
  });
}

/** Cobranças criadas antes dos eventos: vínculo feito pelo organizador, uma única vez. */
async function vincularEvento(user, cobrancaId, body) {
  const eventoId = id(body.evento_id, 'Evento');
  return transaction(async (q) => {
    await prazoDoEvento(q, eventoId);
    const [c] = await q('SELECT evento_id FROM cobrancas WHERE id = ? FOR UPDATE', [cobrancaId]);
    if (!c) fail('Cobrança não encontrada.', 404);
    if (c.evento_id) fail('Esta cobrança já pertence a um evento.', 409);
    await q('UPDATE cobrancas SET evento_id = ? WHERE id = ?', [eventoId, cobrancaId]);
    await audit(q, user, 'vincular_evento', 'cobranca', cobrancaId, { evento_id: eventoId });
    return { ok: true };
  });
}

function historico(entidade, entidadeId) {
  oneOf(entidade, ['despesa', 'parcela', 'cobranca'], 'Tipo');
  return query(
    `SELECT a.acao, a.detalhes, a.criado_em, p.nome_completo AS usuario FROM auditoria a
     JOIN usuarios u ON u.id = a.usuario_id JOIN participantes p ON p.id = u.participante_id
     WHERE a.entidade = ? AND a.entidade_id = ? ORDER BY a.id DESC`, [entidade, entidadeId]);
}

function pagamentos(where = '', params = []) {
  return query(
    `SELECT pg.id, pg.parcela_id, pg.tipo, pg.valor_centavos, pg.data_pagamento, pg.forma, pg.observacao, pg.estorno_de_id,
            pg.criado_em, p.nome_completo AS participante, g.nome_completo AS pagante,
            COALESCE(NULLIF(c.descricao, ''), 'Cobrança') AS descricao, pa.numero,
            ru.nome_completo AS registrado_por, e.id AS estornado_por_id, c.evento_id
     FROM pagamentos pg
     JOIN parcelas pa ON pa.id = pg.parcela_id
     JOIN cobrancas c ON c.id = pa.cobranca_id
     JOIN participantes p ON p.id = pg.participante_id
     JOIN participantes g ON g.id = pg.pagante_id
     JOIN usuarios u ON u.id = pg.registrado_por
     JOIN participantes ru ON ru.id = u.participante_id
     LEFT JOIN pagamentos e ON e.estorno_de_id = pg.id
     ${where} ORDER BY pg.data_pagamento DESC, pg.id DESC`, params);
}

const despesas = () => query(
  `SELECT d.*, p.nome_completo AS responsavel, ev.nome AS evento FROM despesas d LEFT JOIN eventos ev ON ev.id = d.evento_id
   JOIN usuarios u ON u.id = d.criado_por JOIN participantes p ON p.id = u.participante_id
   ORDER BY d.data_despesa DESC, d.id DESC`);

/** Evento é opcional na despesa (há gastos gerais). */
async function eventoDaDespesa(body) {
  if (!body.evento_id) return null;
  const eventoId = id(body.evento_id, 'Evento');
  const [e] = await query('SELECT id FROM eventos WHERE id = ?', [eventoId]);
  if (!e) fail('Evento não encontrado.', 404);
  return eventoId;
}

async function criarDespesa(user, body) {
  const eventoId = await eventoDaDespesa(body);
  const values = [
    text(body.descricao, 'descrição'), text(body.categoria, 'categoria', { max: 60 }), cents(body.valor_centavos),
    date(body.data_despesa), text(body.observacoes, 'Observações', { max: 500, required: false }), user.id,
  ];
  return transaction(async (q) => {
    const r = await q(`INSERT INTO despesas (descricao, categoria, valor_centavos, data_despesa, observacoes, criado_por, evento_id)
                       VALUES (?, ?, ?, ?, ?, ?, ?)`, [...values, eventoId]);
    await audit(q, user, 'criar', 'despesa', r.insertId, { descricao: values[0], valor_centavos: values[2] });
    return { id: r.insertId };
  });
}

async function cancelarDespesa(user, despesaId, motivo) {
  const why = text(motivo, 'motivo', { max: 300 });
  return transaction(async (q) => {
    const [d] = await q('SELECT cancelada_em FROM despesas WHERE id = ? FOR UPDATE', [despesaId]);
    if (!d) fail('Despesa não encontrada.', 404);
    if (d.cancelada_em) fail('Despesa já cancelada.', 409);
    await q('UPDATE despesas SET cancelada_em = CURRENT_TIMESTAMP, cancelada_por = ?, motivo_cancelamento = ? WHERE id = ?',
      [user.id, why, despesaId]);
    await audit(q, user, 'cancelar', 'despesa', despesaId, { motivo: why });
    return { ok: true };
  });
}

const sum = (list, f) => list.reduce((s, x) => s + f(x), 0);
const valid = (p) => p.status !== 'cancelada';

function indicadores(ps, pgs, ds) {
  const ativas = ps.filter(valid);
  const previsto = sum(ativas, (p) => p.valor_centavos);
  const arrecadado = sum(ativas, (p) => p.pago_centavos);
  const gasto = sum(ds.filter((d) => !d.cancelada_em), (d) => d.valor_centavos);
  const meses = {};
  for (const pg of pgs) {
    if (pg.tipo !== 'pagamento' || pg.estornado_por_id) continue;
    const m = pg.data_pagamento.slice(0, 7);
    meses[m] = (meses[m] || 0) + pg.valor_centavos;
  }
  const situacao = { paga: 0, aberta: 0, atrasada: 0 };
  ativas.forEach((p) => { situacao[p.status] += 1; });
  return {
    previsto, arrecadado, pendente: previsto - arrecadado, despesas: gasto, saldo: arrecadado - gasto,
    pessoas_cobradas: new Set(ativas.map((p) => p.participante_id)).size,
    pagamentos_realizados: pgs.filter((p) => p.tipo === 'pagamento' && !p.estornado_por_id).length,
    pagamentos_pendentes: situacao.aberta + situacao.atrasada,
    situacao,
    por_mes: Object.entries(meses).sort().slice(-6).map(([mes, valor]) => ({ mes, valor })),
  };
}

/** Geral (todos os registros) e um resumo por evento; com `eventoId`, só aquele evento. */
async function dashboard(eventoId) {
  const [eventos, ps, pgs, ds, [n]] = await Promise.all([
    require('./eventos').listar(), parcelas(), pagamentos(), despesas(),
    query("SELECT COUNT(*) AS total FROM participantes WHERE situacao = 'ativo'"),
  ]);
  const doEvento = (e) => {
    const desp = ds.filter((d) => d.evento_id === e.id);
    const tem = e.tipo === 'contribuicao' || desp.length > 0;
    return { id: e.id, nome: e.nome, tipo: e.tipo, status: e.status, data_inicio: e.data_inicio, data_fim: e.data_fim, capa_id: e.capa_id,
      financeiro_habilitado: !!e.financeiro_em,
      financeiro: tem ? indicadores(ps.filter((p) => p.evento_id === e.id), pgs.filter((p) => p.evento_id === e.id), desp) : null };
  };
  const saldos = await require('./caixa').saldos();
  if (eventoId) {
    const e = eventos.find((x) => x.id === id(eventoId, 'Evento'));
    if (!e) fail('Evento não encontrado.', 404);
    const [c] = await query('SELECT (SELECT COUNT(*) FROM evento_itens WHERE evento_id = ?) AS itens, (SELECT COUNT(*) FROM evento_imagens WHERE evento_id = ?) AS imagens', [e.id, e.id]);
    return { ...doEvento(e), saldo: saldos.get(e.id) || 0, itens_cronograma: Number(c.itens), imagens: Number(c.imagens) };
  }
  return {
    ...indicadores(ps, pgs, ds),
    participantes: Number(n.total),
    eventos_total: eventos.length,
    eventos_abertos: eventos.filter((e) => e.status === 'aberto').length,
    eventos_finalizados: eventos.filter((e) => e.status === 'finalizado').length,
    sem_evento: ps.some((p) => valid(p) && !p.evento_id) || ds.some((d) => !d.cancelada_em && !d.evento_id),
    caixa: saldos.get(null) || 0,
    eventos: eventos.map((e) => ({ ...doEvento(e), saldo: saldos.get(e.id) || 0 })),
  };
}

/** Área do pagante. O recorte vem SEMPRE da sessão. `evento` 0 = cobranças antigas sem evento. */
async function minhaArea(user, evento) {
  const me = user.participante_id;
  const dependentes = await query(
    `SELECT p.id, p.nome_completo AS nome FROM responsaveis r JOIN participantes p ON p.id = r.dependente_id
     WHERE r.pagante_id = ? AND r.fim_em IS NULL ORDER BY p.nome_completo`, [me]);
  const ids = [me, ...dependentes.map((d) => d.id)];
  const escolhas = await require('./escolhas').pendentes(user, true);
  let ps = await parcelas(ids);
  const marks = ids.map(() => '?').join(',');
  let historico = await pagamentos(`WHERE pg.pagante_id = ? OR pg.participante_id IN (${marks})`, [me, ...ids]);
  const totals = (list) => {
    const a = list.filter(valid);
    return { devido: sum(a, (p) => p.valor_centavos), pago: sum(a, (p) => p.pago_centavos), pendente: sum(a, (p) => p.saldo_centavos) };
  };

  if (evento === undefined) {
    const eventos = await require('./eventos').listar();
    const chaves = [...new Set([...ps, ...historico, ...escolhas].map((p) => p.evento_id || 0))];
    return { ...totals(ps), eventos: chaves.map((k) => {
      const e = eventos.find((x) => x.id === k);
      return { id: k, nome: e ? e.nome : 'Cobranças sem evento', data_inicio: e?.data_inicio || null, data_fim: e?.data_fim || null,
        capa_id: e?.capa_id || null, status: e?.status || null, ...totals(ps.filter((p) => (p.evento_id || 0) === k)) };
    }) };
  }

  if (evento === 'todos') {
    const nomes = new Map(ps.map((p) => [p.evento_id, p.evento]));
    return { ...totals(ps), escolhas, parcelas: ps, historico: historico.map((p) => ({ ...p, evento: nomes.get(p.evento_id) })),
      pessoas: [{ id: me, nome: user.nome }, ...dependentes] };
  }
  const alvo = Number(evento);
  ps = ps.filter((p) => (p.evento_id || 0) === alvo);
  historico = historico.filter((p) => (p.evento_id || 0) === alvo);
  // Quem não tem relação com o evento não descobre nem o nome por aqui.
  if (!ps.length && !historico.length) fail('Não há valores seus neste evento.', 404);
  const [e] = alvo ? await query('SELECT nome FROM eventos WHERE id = ?', [alvo]) : [{ nome: 'Cobranças sem evento' }];
  return {
    nome: e.nome, ...totals(ps), historico, parcelas: ps,
    proximos: ps.filter((p) => p.status === 'aberta' || p.status === 'atrasada'),
    pessoas: [{ id: me, nome: user.nome }, ...dependentes].map((d) => {
      const own = ps.filter((p) => p.participante_id === d.id);
      return { ...d, ...totals(own), atrasadas: own.filter((p) => p.status === 'atrasada').length };
    }),
  };
}

async function relatorios() {
  const [ps, ds] = await Promise.all([parcelas(), despesas()]);
  const group = (list, keyOf, add, init) => Object.values(list.reduce((acc, x) => {
    const k = keyOf(x);
    acc[k] = acc[k] || init(x);
    add(acc[k], x);
    return acc;
  }, {}));
  return {
    por_pagante: group(ps.filter(valid), (p) => p.pagante_id,
      (t, p) => { t.devido += p.valor_centavos; t.pago += p.pago_centavos; t.pendente += p.saldo_centavos; },
      (p) => ({ nome: p.pagante, devido: 0, pago: 0, pendente: 0 })).sort((a, b) => b.pendente - a.pendente),
    por_categoria: group(ds.filter((d) => !d.cancelada_em), (d) => d.categoria,
      (t, d) => { t.total += d.valor_centavos; }, (d) => ({ categoria: d.categoria, total: 0 })).sort((a, b) => b.total - a.total),
  };
}

module.exports = {
  vincularEvento, registrarLote, editarDespesa, editarParcela, editarCobranca, historico,
  parcelas, criarCobranca, cancelarParcela, registrarPagamento, estornar, pagamentos,
  despesas, criarDespesa, cancelarDespesa, dashboard, minhaArea, relatorios,
};
