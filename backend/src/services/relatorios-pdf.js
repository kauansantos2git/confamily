const env = require('../config/env');
const fin = require('./financeiro');
const pessoas = require('./pessoas');
const { gerarPdf } = require('./pdf');
const { fail, date, today } = require('./util');

const brl = (c) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const br = (iso) => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '');
const soma = (l, f) => l.reduce((s, x) => s + f(x), 0);
const FORMAS = { pix: 'Pix', dinheiro: 'Dinheiro', cartao: 'Cartão', transferencia: 'Transferência' };
const col = (t, w, dir = false) => ({ t, w, dir });

const TITULOS = {
  geral: 'Relatório financeiro geral', arrecadacao: 'Relatório de arrecadação', despesas: 'Relatório de despesas',
  cobrancas: 'Relatório de cobranças', pagamentos: 'Relatório de pagamentos', participantes: 'Relatório de participantes',
};

async function gerar(tipo, inicio, fim) {
  if (!Object.prototype.hasOwnProperty.call(TITULOS, tipo)) fail('Relatório inexistente.', 404);
  const de = inicio ? date(inicio, 'Data inicial') : null;
  const ate = fim ? date(fim, 'Data final') : null;
  if (de && ate && de > ate) fail('A data inicial é maior que a final.');
  const dentro = (d) => (!de || d >= de) && (!ate || d <= ate);
  let periodo = de || ate ? `${de ? br(de) : 'início'} a ${ate ? br(ate) : 'hoje em diante'}` : 'todo o histórico';

  const parcelas = async () => (await fin.parcelas()).filter((p) => dentro(p.vencimento));
  const pagamentos = async () => (await fin.pagamentos()).filter((p) => dentro(p.data_pagamento));
  const despesas = async () => (await fin.despesas()).filter((d) => dentro(d.data_despesa));
  // Estorno anula o pagamento original: a arrecadação considera só os pagamentos que continuam válidos.
  const validos = async () => (await pagamentos()).filter((p) => p.tipo === 'pagamento' && !p.estornado_por_id).reverse();

  const secDespesas = (lista) => {
    const ativas = lista.filter((d) => !d.cancelada_em).reverse();
    return {
      titulo: 'Despesas',
      colunas: [col('Data', 12), col('Descrição', 34), col('Categoria', 18), col('Lançado por', 20), col('Valor', 16, true)],
      linhas: ativas.map((d) => [br(d.data_despesa), d.descricao, d.categoria, d.responsavel, brl(d.valor_centavos)]),
      total: ['Total', '', '', '', brl(soma(ativas, (d) => d.valor_centavos))],
    };
  };
  const secArrecadacao = (lista) => {
    const dias = {};
    for (const p of lista) {
      const d = dias[p.data_pagamento] || (dias[p.data_pagamento] = { n: 0, v: 0 });
      d.n += 1; d.v += p.valor_centavos;
    }
    return {
      titulo: 'Arrecadação por dia',
      colunas: [col('Data', 40), col('Lançamentos', 30, true), col('Valor arrecadado', 30, true)],
      linhas: Object.keys(dias).sort().map((d) => [br(d), String(dias[d].n), brl(dias[d].v)]),
      total: ['Total', String(lista.length), brl(soma(lista, (p) => p.valor_centavos))],
    };
  };

  let secoes;
  if (tipo === 'geral') {
    const [ps, pg, ds] = [(await parcelas()).filter((p) => p.status !== 'cancelada'), await validos(), await despesas()];
    const arrecadado = soma(pg, (p) => p.valor_centavos);
    const gasto = soma(ds.filter((d) => !d.cancelada_em), (d) => d.valor_centavos);
    secoes = [{
      titulo: 'Resumo',
      colunas: [col('Indicador', 70), col('Valor', 30, true)],
      linhas: [
        ['Previsto (parcelas com vencimento no período)', brl(soma(ps, (p) => p.valor_centavos))],
        ['Pendente (dessas parcelas, na data de hoje)', brl(soma(ps, (p) => p.saldo_centavos))],
        ['Arrecadado (pagamentos recebidos no período)', brl(arrecadado)],
        ['Despesas (no período)', brl(gasto)],
        ['Saldo do período (arrecadado - despesas)', brl(arrecadado - gasto)],
      ],
      total: null,
    }, secArrecadacao(pg), secDespesas(ds)];
  } else if (tipo === 'arrecadacao') {
    secoes = [secArrecadacao(await validos())];
  } else if (tipo === 'despesas') {
    const ds = await despesas();
    const cats = {};
    ds.filter((d) => !d.cancelada_em).forEach((d) => { cats[d.categoria] = (cats[d.categoria] || 0) + d.valor_centavos; });
    secoes = [secDespesas(ds), {
      titulo: 'Total por categoria', colunas: [col('Categoria', 70), col('Total', 30, true)],
      linhas: Object.entries(cats).sort((a, b) => b[1] - a[1]).map(([c, v]) => [c, brl(v)]), total: null,
    }];
  } else if (tipo === 'cobrancas') {
    const ps = (await parcelas()).filter((p) => p.status !== 'cancelada');
    periodo += ' (por vencimento)';
    secoes = [{
      titulo: 'Parcelas',
      colunas: [col('Vencimento', 12), col('Pessoa', 19), col('Responsável', 17), col('Cobrança', 17), col('Valor', 12, true), col('Saldo', 12, true), col('Situação', 11)],
      linhas: ps.map((p) => [br(p.vencimento), p.participante, p.pagante, `${p.descricao} ${p.numero}/${p.num_parcelas}`, brl(p.valor_centavos), brl(p.saldo_centavos), p.status]),
      total: ['Total', '', '', '', brl(soma(ps, (p) => p.valor_centavos)), brl(soma(ps, (p) => p.saldo_centavos)), ''],
    }];
  } else if (tipo === 'pagamentos') {
    const pg = (await pagamentos()).reverse();
    const liquido = soma(pg, (p) => (p.tipo === 'estorno' ? -p.valor_centavos : p.valor_centavos));
    secoes = [{
      titulo: 'Movimentações (inclui estornos)',
      colunas: [col('Data', 12), col('Pessoa', 19), col('Pagante', 17), col('Cobrança', 18), col('Forma', 11), col('Tipo', 10), col('Valor', 13, true)],
      linhas: pg.map((p) => [br(p.data_pagamento), p.participante, p.pagante, `${p.descricao} ${p.numero}`, FORMAS[p.forma], p.tipo,
        `${p.tipo === 'estorno' ? '- ' : ''}${brl(p.valor_centavos)}`]),
      total: ['Total líquido', '', '', '', '', '', brl(liquido)],
    }];
  } else {
    const lista = await pessoas.list();
    periodo = `situação em ${br(today())}`;
    secoes = [{
      titulo: 'Participantes',
      colunas: [col('Nome', 30), col('Perfil', 15), col('Situação', 11), col('Telefone', 17), col('Responsável financeiro', 27)],
      linhas: lista.map((p) => [p.nome_completo, p.perfil, p.situacao, p.telefone || '', p.responsavel_nome || '']),
      total: ['Total de pessoas', String(lista.length), '', '', ''],
    }];
  }
  const geradoEm = new Intl.DateTimeFormat('pt-BR', { timeZone: env.timezone, dateStyle: 'short', timeStyle: 'medium' }).format(new Date());
  return { nome: `confamily-${tipo}-${today()}`, buffer: gerarPdf({ titulo: TITULOS[tipo], periodo, geradoEm, secoes }) };
}

module.exports = { gerar };
