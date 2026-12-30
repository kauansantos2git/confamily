/** Cobranças aguardando o pagante escolher à vista ou parcelado. */
const { query, transaction } = require('../config/db');
const { limiteParcelas } = require('./eventos');
const { fail, id, oneOf, addMonths, audit, today } = require('./util');

/** Opções permitidas. Parcelado: cada parcela sobe para o próximo real inteiro. */
function opcoes(total, primeiroConfigurado, limite, permite) {
  const hoje = today();
  const primeiro = primeiroConfigurado > hoje ? primeiroConfigurado : hoje;
  const montar = (n, valor, vencimentos) => ({
    n, valor_centavos: valor, total_centavos: valor * n, diferenca_centavos: valor * n - total, vencimentos,
  });
  const lista = [montar(1, total, [primeiro <= limite ? primeiro : (hoje > limite ? hoje : limite)])];
  if (permite && hoje <= limite) {
    for (let n = 2; n <= 24 && addMonths(primeiro, n - 1) <= limite; n += 1) {
      lista.push(montar(n, Math.ceil(total / n / 100) * 100, Array.from({ length: n }, (_, i) => addMonths(primeiro, i))));
    }
  }
  return lista;
}

/** Quem responde hoje pela pessoa e se consegue entrar no Financeiro. */
async function responsavelDe(q, participanteId) {
  const [r] = await q('SELECT pagante_id FROM responsaveis WHERE dependente_id = ? AND fim_em IS NULL', [participanteId]);
  const pagante = r ? r.pagante_id : participanteId;
  const [u] = await q(`SELECT u.id FROM usuarios u JOIN participantes p ON p.id = u.participante_id
                       WHERE p.id = ? AND u.ativo = 1 AND p.perfil IN ('pagante', 'organizador')`, [pagante]);
  return { pagante, temAcesso: !!u };
}
/** O organizador só escolhe no lugar de quem não tem acesso ao Financeiro. */
const podeEscolher = (user, r) => r.pagante === user.participante_id || (user.perfil === 'organizador' && !r.temAcesso);

/** `soMinhas` recorta pela sessão; sem ele (organizador) lista todas. */
async function pendentes(user, soMinhas) {
  const rows = await query(
    `SELECT cp.cobranca_id, cp.participante_id, cp.valor_centavos, p.nome_completo AS participante,
            c.descricao, c.evento_id, c.permite_parcelamento, c.primeiro_vencimento, e.nome AS evento, e.data_inicio
     FROM cobranca_pessoas cp
     JOIN cobrancas c ON c.id = cp.cobranca_id
     JOIN eventos e ON e.id = c.evento_id
     JOIN participantes p ON p.id = cp.participante_id
     WHERE cp.escolhida_em IS NULL AND cp.cancelada_em IS NULL AND e.tipo = 'contribuicao' AND e.financeiro_em IS NOT NULL
     ORDER BY c.id, p.nome_completo`);
  const lista = [];
  for (const row of rows) {
    const r = await responsavelDe(query, row.participante_id);
    if (soMinhas && r.pagante !== user.participante_id) continue;
    const [g] = await query('SELECT nome_completo FROM participantes WHERE id = ?', [r.pagante]);
    const limite = limiteParcelas(row.data_inicio);
    lista.push({ ...row, pagante_id: r.pagante, pagante: g.nome_completo, limite, pode_escolher: podeEscolher(user, r),
      opcoes: opcoes(row.valor_centavos, row.primeiro_vencimento, limite, row.permite_parcelamento) });
  }
  return lista;
}

/** body: { cobranca_id, participante_id, modalidade, parcelas, total_centavos } */
async function escolher(user, body) {
  const cobrancaId = id(body.cobranca_id, 'Cobrança');
  const pid = id(body.participante_id, 'Participante');
  const modalidade = oneOf(body.modalidade, ['avista', 'parcelado'], 'Modalidade');
  const n = modalidade === 'avista' ? 1 : id(body.parcelas, 'Número de parcelas');

  return transaction(async (q) => {
    const [c] = await q('SELECT evento_id, permite_parcelamento, primeiro_vencimento FROM cobrancas WHERE id = ? AND modo_escolha = 1', [cobrancaId]);
    const r = await responsavelDe(q, pid);
    if (!c || !podeEscolher(user, r)) fail('Cobrança não encontrada.', 404);
    // Mesma ordem de bloqueio da criação: evento e depois a pessoa na cobrança.
    const [e] = await q('SELECT data_inicio, tipo, financeiro_em FROM eventos WHERE id = ? FOR UPDATE', [c.evento_id]);
    if (!e || e.tipo !== 'contribuicao' || !e.financeiro_em) fail('Este evento não tem financeiro habilitado.', 409);
    const [cp] = await q('SELECT valor_centavos, escolhida_em, cancelada_em FROM cobranca_pessoas WHERE cobranca_id = ? AND participante_id = ? FOR UPDATE',
      [cobrancaId, pid]);
    if (!cp) fail('Cobrança não encontrada.', 404);
    if (cp.cancelada_em) fail('Esta cobrança foi cancelada.', 409);
    if (cp.escolhida_em) fail('Esta cobrança já foi gerada.', 409);
    const opcao = opcoes(cp.valor_centavos, c.primeiro_vencimento, limiteParcelas(e.data_inicio), c.permite_parcelamento)
      .find((o) => o.n === n);
    if (!opcao || (modalidade === 'parcelado' && n < 2)) fail('Opção de pagamento não permitida.', 409);
    if (body.total_centavos !== opcao.total_centavos) fail('Os valores mudaram. Recarregue a página e confira.', 409);

    for (let i = 0; i < n; i += 1) {
      await q('INSERT INTO parcelas (cobranca_id, participante_id, pagante_id, numero, valor_centavos, vencimento) VALUES (?, ?, ?, ?, ?, ?)',
        [cobrancaId, pid, r.pagante, i + 1, opcao.valor_centavos, opcao.vencimentos[i]]);
    }
    await q(`UPDATE cobranca_pessoas SET num_parcelas = ?, total_gerado_centavos = ?, arredondamento_centavos = ?,
             escolhida_em = CURRENT_TIMESTAMP, escolhida_por = ? WHERE cobranca_id = ? AND participante_id = ?`,
      [n, opcao.total_centavos, opcao.diferenca_centavos, user.id, cobrancaId, pid]);
    await audit(q, user, 'gerar', 'cobranca', cobrancaId, { participante_id: pid, modalidade, parcelas: n,
      valor_original: cp.valor_centavos, total_gerado: opcao.total_centavos, arredondamento: opcao.diferenca_centavos });
    return { ok: true };
  });
}

module.exports = { opcoes, pendentes, escolher };
