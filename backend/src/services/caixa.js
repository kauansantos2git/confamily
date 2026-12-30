const { query, transaction } = require('../config/db');
const { fail, text, id, cents, date, audit, today } = require('./util');
const SIGNED = "CASE WHEN pg.tipo = 'estorno' THEN -CAST(pg.valor_centavos AS SIGNED) ELSE CAST(pg.valor_centavos AS SIGNED) END";

// NULL em evento = Caixa da Família. Saldos são sempre calculados a partir das movimentações.
const PARTES = `
  SELECT c.evento_id AS caixa, ${SIGNED} AS v FROM pagamentos pg JOIN parcelas pa ON pa.id = pg.parcela_id JOIN cobrancas c ON c.id = pa.cobranca_id
  UNION ALL SELECT evento_id, -CAST(valor_centavos AS SIGNED) FROM despesas WHERE cancelada_em IS NULL
  UNION ALL SELECT destino_evento_id, CAST(valor_centavos AS SIGNED) FROM movimentos_caixa
  UNION ALL SELECT origem_evento_id, -CAST(valor_centavos AS SIGNED) FROM movimentos_caixa WHERE tipo = 'transferencia'`;

async function saldos() {
  const linhas = await query(`SELECT caixa, SUM(v) AS saldo FROM (${PARTES}) t GROUP BY caixa`);
  return new Map(linhas.map((l) => [l.caixa, Number(l.saldo)]));
}

async function saldoDe(q, caixa) {
  const [r] = await q(`SELECT COALESCE(SUM(v), 0) AS saldo FROM (${PARTES}) t WHERE caixa <=> ?`, [caixa]);
  return Number(r.saldo);
}

/** Uma trava única serializa as transferências, evitando gastar o mesmo saldo duas vezes. */
const travado = (fn) => transaction(async (q) => {
  await q('SELECT id FROM caixa_trava WHERE id = 1 FOR UPDATE');
  return fn(q);
});

const inserir = (q, v) => q(`INSERT INTO movimentos_caixa (tipo, origem_evento_id, destino_evento_id, valor_centavos, descricao,
  observacoes, data_movimento, criado_por, chave) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, v);

const eventoOuCaixa = async (q, valor) => {
  if (!valor) return null;
  const [e] = await q('SELECT id FROM eventos WHERE id = ?', [id(valor, 'Evento')]);
  if (!e) fail('Evento não encontrado.', 404);
  return e.id;
};

async function registrar(user, tipo, body) {
  const valor = cents(body.valor_centavos);
  const chave = text(body.chave, 'Chave', { max: 40 });
  const obs = text(body.observacoes, 'Observações', { max: 500, required: false });
  return travado(async (q) => {
    const [repetido] = await q('SELECT id FROM movimentos_caixa WHERE chave = ?', [chave]);
    if (repetido) return { ok: true };
    const destino = await eventoOuCaixa(q, body.destino);
    let origem = null;
    let descricao = 'Transferência';
    let dia = today();
    if (tipo === 'transferencia') {
      origem = await eventoOuCaixa(q, body.origem);
      if (origem === destino) fail('Origem e destino devem ser diferentes.');
      if (valor > await saldoDe(q, origem)) fail('O valor é maior que o saldo disponível na origem.', 409);
    } else {
      descricao = text(body.descricao, 'descrição');
      dia = date(body.data_movimento);
    }
    const r = await inserir(q, [tipo, origem, destino, valor, descricao, obs, dia, user.id, chave]);
    await audit(q, user, 'criar', 'movimento_caixa', r.insertId, { tipo, origem, destino, valor_centavos: valor });
    return { ok: true };
  });
}

/** Transfere o saldo positivo de cada evento recém-finalizado, uma única vez por finalização. */
async function varrer() {
  const pendentes = await query("SELECT id FROM eventos WHERE status = 'finalizado' AND saldo_transferido = 0");
  for (const { id: evento } of pendentes) {
    await travado(async (q) => {
      const r = await q("UPDATE eventos SET saldo_transferido = 1 WHERE id = ? AND status = 'finalizado' AND saldo_transferido = 0", [evento]);
      if (!r.affectedRows) return;
      const saldo = await saldoDe(q, evento);
      if (saldo > 0) await inserir(q, ['transferencia', evento, null, saldo, 'Transferência automática na finalização', null, today(), null, null]);
    });
  }
}

/** Histórico de um caixa (null = Caixa da Família). */
async function extrato(eventoId) {
  const c = eventoId ? id(eventoId, 'Evento') : null;
  const nome = "COALESCE(e.nome, 'Caixa da Família')";
  const movimentos = await query(
    `SELECT * FROM (
       SELECT m.criado_em, m.data_movimento AS data, IF(m.tipo = 'entrada', 'Entrada externa',
           IF(m.destino_evento_id <=> ?, 'Transferência recebida', 'Transferência enviada')) AS tipo,
         CONCAT(m.descricao, IF(m.observacoes IS NULL, '', CONCAT(' · ', m.observacoes))) AS descricao,
         IF(m.tipo = 'transferencia' AND NOT (m.destino_evento_id <=> ?), -CAST(m.valor_centavos AS SIGNED), m.valor_centavos) AS valor,
         IF(m.tipo = 'entrada', NULL, IF(m.destino_evento_id <=> ?, COALESCE(o.nome, 'Caixa da Família'), ${nome})) AS outro, m.criado_por
       FROM movimentos_caixa m LEFT JOIN eventos o ON o.id = m.origem_evento_id LEFT JOIN eventos e ON e.id = m.destino_evento_id
       WHERE m.destino_evento_id <=> ? OR (m.tipo = 'transferencia' AND m.origem_evento_id <=> ?)
       UNION ALL SELECT criado_em, data_despesa, 'Despesa', descricao, -CAST(valor_centavos AS SIGNED), NULL, criado_por
       FROM despesas WHERE cancelada_em IS NULL AND evento_id <=> ?
       UNION ALL SELECT pg.criado_em, pg.data_pagamento, IF(pg.tipo = 'estorno', 'Estorno', 'Pagamento'), c.descricao, ${SIGNED}, NULL, NULL
       FROM pagamentos pg JOIN parcelas pa ON pa.id = pg.parcela_id JOIN cobrancas c ON c.id = pa.cobranca_id WHERE c.evento_id <=> ?
     ) t ORDER BY data DESC, criado_em DESC`, [c, c, c, c, c, c, c]);
  const nomes = new Map((await query('SELECT u.id, p.nome_completo AS nome FROM usuarios u JOIN participantes p ON p.id = u.participante_id')).map((u) => [u.id, u.nome]));
  const eventos = await query('SELECT id, nome FROM eventos ORDER BY data_inicio DESC');
  return { saldo: await saldoDe(query, c), saldo_caixa_familia: await saldoDe(query, null), eventos,
    movimentos: movimentos.map((m) => ({ ...m, responsavel: nomes.get(m.criado_por) || (m.tipo.startsWith('Transf') ? 'Sistema' : null) })) };
}

module.exports = { saldos, registrar, varrer, extrato };
