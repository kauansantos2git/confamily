import { api } from './api.js';
import { iniciar, render, falha } from './layout.js';
import { h, stat, brl, dataBR, selo, vazio, FORMAS } from './ui.js';
import { cartaoEscolha } from './escolha-pagamento.js';

const url = new URLSearchParams(location.search);
const tela = url.get('tela');
const evento = url.get('evento');
const link = (t) => `/pages/financeiro.html?${new URLSearchParams({ ...(t && { tela: t }), ...(evento !== null && { evento }) })}`;
const soma = (l, k) => l.reduce((t, x) => t + Number(x[k]), 0);
const situacao = (p) => (p.status === 'cancelada' ? ['cancelada', 'Cancelada'] : p.saldo_centavos <= 0 ? ['paga', 'Paga']
  : p.status === 'atrasada' ? ['atrasada', 'Atrasada'] : p.pago_centavos > 0 ? ['parcial', 'Parcialmente paga'] : ['pendente', 'Pendente']);
const marca = ([classe, texto]) => h('span', { class: `marca-fin ${classe}` }, texto);
const linha = (titulo, detalhe, valor, extra) => h('div', { class: 'card item' },
  h('div', { class: 'info' }, h('strong', {}, titulo), h('small', {}, detalhe), h('br'), extra), h('div', { class: 'valor' }, brl(valor)));
const aEscolher = (lista) => lista.length > 0 && [h('h2', {}, 'Escolha como pagar'),
  h('div', { class: 'lista' }, lista.map((c) => cartaoEscolha(c, () => location.reload())))];
const filtroPessoa = (d, user, aoMudar) => d.pessoas.length > 1 && h('label', {}, 'Pessoa', h('select', { onchange: aoMudar },
  h('option', { value: '' }, 'Todos'), d.pessoas.map((p) => h('option', { value: p.id }, p.id === user.participante_id ? `Eu (${p.nome})` : p.nome))));

function resumo(d, parcelas, escolhas) {
  const validas = parcelas.filter((p) => p.status !== 'cancelada');
  const proximas = validas.filter((p) => p.saldo_centavos > 0).sort((a, b) => a.vencimento.localeCompare(b.vencimento)).slice(0, 3);
  render('Financeiro', null,
    h('div', { class: 'grade' }, stat('Total devido', brl(soma(validas, 'valor_centavos'))), stat('Total pago', brl(soma(validas, 'pago_centavos'))), stat('Total pendente', brl(soma(validas, 'saldo_centavos')), 'destaque')),
    aEscolher(escolhas),
    h('h2', {}, 'Próximos vencimentos'),
    h('div', { class: 'lista' }, proximas.length ? proximas.map((p) => linha(p.descricao, `${p.evento || 'Sem evento'} · ${p.participante} · vence ${dataBR(p.vencimento)}`, p.saldo_centavos, marca(situacao(p)))) : vazio('Tudo em dia!')),
    h('div', { class: 'acessos-fin' }, h('a', { class: 'card', href: link('cobrancas') }, 'Ver cobranças e parcelas'), h('a', { class: 'card', href: link('historico') }, 'Histórico de pagamentos')));
}

function cobrancas(d, parcelas, user, escolhas) {
  const lista = h('div', { class: 'lista' });
  const desenhar = (pessoa) => {
    const grupos = new Map();
    for (const p of parcelas.filter((x) => !pessoa || x.participante_id === pessoa)) {
      const k = `${p.cobranca_id}-${p.participante_id}`;
      grupos.set(k, [...(grupos.get(k) || []), p]);
    }
    lista.replaceChildren(...(grupos.size ? [...grupos.values()].map((g) => {
      const v = g.filter((p) => p.status !== 'cancelada');
      const geral = { status: !v.length ? 'cancelada' : v.some((p) => p.status === 'atrasada') ? 'atrasada' : 'aberta', saldo_centavos: soma(v, 'saldo_centavos'), pago_centavos: soma(v, 'pago_centavos') };
      return h('details', { class: 'card cobranca' }, h('summary', {}, h('strong', {}, g[0].descricao), ' ', marca(situacao(geral)),
        h('small', {}, `${g[0].evento || 'Sem evento'} · ${g[0].participante} · ${v.length} parcela(s)`),
        h('small', {}, `Total ${brl(soma(v, 'valor_centavos'))} · Pago ${brl(geral.pago_centavos)} · Pendente ${brl(geral.saldo_centavos)}`)),
      g.map((p) => linha(`Parcela ${p.numero}`, `Vence ${dataBR(p.vencimento)} · Pago ${brl(p.pago_centavos)} · Resta ${brl(p.status === 'cancelada' ? 0 : p.saldo_centavos)}`, p.valor_centavos, marca(situacao(p)))));
    }) : [vazio('Nenhuma cobrança.')]));
  };
  desenhar(0);
  render('Cobranças e parcelas', null, aEscolher(escolhas), filtroPessoa(d, user, (e) => desenhar(Number(e.target.value))), lista);
}

function historico(d, pagamentos, user) {
  const lista = h('div', { class: 'lista' });
  let pessoa = 0;
  const data = () => h('input', { type: 'date', onchange: () => desenhar() });
  const de = data(); const ate = data();
  const iso = (x) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  const periodo = h('select', { onchange: () => {
    const hoje = new Date();
    const inicio = { 30: new Date(Date.now() - 30 * 86400000), mes: new Date(hoje.getFullYear(), hoje.getMonth(), 1), ano: new Date(hoje.getFullYear(), 0, 1) }[periodo.value];
    de.value = inicio ? iso(inicio) : ''; ate.value = inicio ? iso(hoje) : ''; desenhar();
  } }, [['', 'Todo o período'], ['30', 'Últimos 30 dias'], ['mes', 'Este mês'], ['ano', 'Este ano']].map(([v, t]) => h('option', { value: v }, t)));
  function desenhar() {
    const vis = pagamentos.filter((p) => { const dia = String(p.data_pagamento).slice(0, 10);
      return (!pessoa || p.participante_id === pessoa) && (!de.value || dia >= de.value) && (!ate.value || dia <= ate.value); });
    lista.replaceChildren(...(vis.length ? vis.map((p) => linha(p.participante, `${dataBR(p.data_pagamento)} · ${p.evento || 'Sem evento'} · ${p.descricao} (parcela ${p.numero}) · ${FORMAS[p.forma]}`, p.valor_centavos,
      selo(p.tipo === 'estorno' ? 'estorno' : p.estornado_por_id ? 'estornado' : 'paga'))) : [vazio('Nenhum pagamento no período.')]));
  }
  desenhar();
  render('Histórico de pagamentos', null, h('div', { class: 'filtros' }, h('label', {}, 'Período', periodo), h('label', {}, 'De', de), h('label', {}, 'Até', ate),
    filtroPessoa(d, user, (e) => { pessoa = Number(e.target.value); desenhar(); })), lista);
}

try {
  const user = await iniciar({ somentePagante: true });
  const d = await api('/minha-area?evento=todos');
  const doEvento = (l) => l.filter((x) => evento === null || String(x.evento_id || 0) === evento);
  if (tela === 'cobrancas') cobrancas(d, doEvento(d.parcelas), user, doEvento(d.escolhas));
  else if (tela === 'historico') historico(d, doEvento(d.historico), user);
  else resumo(d, doEvento(d.parcelas), doEvento(d.escolhas));
} catch (e) { falha(e); }
