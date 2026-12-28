import { api } from './api.js';
import { iniciar, render, falha } from './layout.js';
import { h, brl, emReais, vazio, FORMAS, hoje, aviso } from './ui.js';

function baixarCSV(nome, linhas) {
  // Prefixa células que o Excel interpretaria como fórmula.
  const cel = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; return `"${s.replace(/"/g, '""')}"`; };
  const blob = new Blob(['\ufeff', linhas.map((l) => l.map(cel).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = h('a', { href: URL.createObjectURL(blob), download: `${nome}-${hoje()}.csv` });
  a.click();
  URL.revokeObjectURL(a.href);
}
const tabela = (cab, linhas) => (linhas.length ? h('div', { class: 'card tabela' }, h('table', {},
  h('thead', {}, h('tr', {}, cab.map((c) => h('th', {}, c)))),
  h('tbody', {}, linhas.map((l) => h('tr', {}, l.map((c) => h('td', {}, c))))))) : vazio('Sem dados.'));
const botao = (texto, fn) => h('button', { class: 'btn sec mini', onclick: () => fn().catch((e) => falha(e)) }, texto);

try {
  await iniciar({ somenteOrganizador: true });
  const r = await api('/relatorios');
  const inicio = h('input', { type: 'date' });
  const fim = h('input', { type: 'date' });
  const pdf = async (tipo) => {
    const q = new URLSearchParams({ ...(inicio.value && { inicio: inicio.value }), ...(fim.value && { fim: fim.value }) });
    const res = await fetch(`/api/relatorios/pdf/${tipo}?${q}`);
    if (!res.ok) { aviso((await res.json().catch(() => ({}))).erro || 'Não foi possível gerar o PDF.'); return; }
    const a = h('a', { href: URL.createObjectURL(await res.blob()), download: `confamily-${tipo}-${hoje()}.pdf` });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  };
  render('Relatórios', null,
    h('h2', {}, 'Relatórios em PDF'),
    h('div', { class: 'filtros' }, h('label', {}, 'De', inicio), h('label', {}, 'Até', fim)),
    h('p', { class: 'suave' }, 'Deixe em branco para incluir tudo.'),
    h('div', { class: 'atalhos' }, [['geral', 'Financeiro geral'], ['arrecadacao', 'Arrecadação'], ['despesas', 'Despesas'], ['cobrancas', 'Cobranças'], ['pagamentos', 'Pagamentos'], ['participantes', 'Participantes']]
      .map(([t, n]) => h('button', { type: 'button', class: 'btn sec', onclick: () => pdf(t).catch((e) => aviso(e.message)) }, n))),
    h('h2', {}, 'Por responsável financeiro'),
    tabela(['Nome', 'Devido', 'Pago', 'Pendente'], r.por_pagante.map((p) => [p.nome, brl(p.devido), brl(p.pago), brl(p.pendente)])),
    h('h2', {}, 'Despesas por categoria'),
    tabela(['Categoria', 'Total'], r.por_categoria.map((c) => [c.categoria, brl(c.total)])),
    h('h2', {}, 'Exportar planilhas (CSV)'),
    h('p', { class: 'botoes' },
      botao('Parcelas', async () => baixarCSV('parcelas', [['Pessoa', 'Responsável', 'Cobrança', 'Parcela', 'Vencimento', 'Valor', 'Pago', 'Saldo', 'Situação'],
        ...(await api('/parcelas')).map((p) => [p.participante, p.pagante, p.descricao, p.numero, p.vencimento, emReais(p.valor_centavos), emReais(p.pago_centavos), emReais(p.saldo_centavos), p.status])])),
      botao('Pagamentos', async () => baixarCSV('pagamentos', [['Data', 'Tipo', 'Pessoa', 'Pagante', 'Cobrança', 'Valor', 'Forma', 'Observação', 'Registrado por'],
        ...(await api('/pagamentos')).map((p) => [p.data_pagamento, p.tipo, p.participante, p.pagante, p.descricao, emReais(p.valor_centavos), FORMAS[p.forma], p.observacao, p.registrado_por])])),
      botao('Despesas', async () => baixarCSV('despesas', [['Data', 'Descrição', 'Categoria', 'Valor', 'Responsável', 'Cancelada', 'Motivo'],
        ...(await api('/despesas')).map((d) => [d.data_despesa, d.descricao, d.categoria, emReais(d.valor_centavos), d.responsavel, d.cancelada_em ? 'sim' : '', d.motivo_cancelamento])]))));
} catch (e) { falha(e); }
