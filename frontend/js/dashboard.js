import { api } from './api.js';
import { iniciar, render, falha } from './layout.js';
import { h, brl, stat, saldo, vazio, selo, aviso } from './ui.js';
import { barras, proporcao } from './graficos.js';
import { cardEvento, capa, periodo, TIPOS } from './eventos-comum.js';

const eventoId = new URLSearchParams(location.search).get('evento');
const graficos = (d) => h('div', { class: 'duas' },
  h('section', {}, h('h2', {}, 'Arrecadação por mês (R$)'), h('div', { class: 'card' }, barras(d.por_mes))),
  h('section', {}, h('h2', {}, 'Situação das parcelas'), h('div', { class: 'card' }, proporcao(d.situacao))));
const atalhos = (q) => h('div', { class: 'atalhos' }, [['cobrancas', 'Cobranças'], ['pagamentos', 'Pagamentos'], ['despesas', 'Despesas'], !q && ['relatorios', 'Relatórios']]
  .filter(Boolean).map(([p, t]) => h('a', { class: 'card', href: `/pages/${p}.html${q}` }, t)));

async function geral() {
  const d = await api('/dashboard');
  render('Dashboard', h('a', { class: 'btn', href: '/pages/pagamentos.html' }, 'Receber'),
    h('a', { class: 'card card-saldo', href: '/pages/caixa.html' }, h('strong', {}, 'Caixa da Família'), saldo(d.caixa)),
    h('div', { class: 'grade' }, d.eventos.filter((e) => e.status !== 'finalizado').map((e) =>
      h('a', { class: 'card card-saldo', href: `/pages/dashboard.html?evento=${e.id}` }, h('span', {}, e.nome), saldo(e.saldo)))),
    h('h2', {}, 'Geral'),
    h('div', { class: 'grade' },
      stat('Eventos', d.eventos_total), stat('Em aberto', d.eventos_abertos), stat('Finalizados', d.eventos_finalizados), stat('Participantes ativos', d.participantes),
      stat('Previsto', brl(d.previsto)), stat('Arrecadado', brl(d.arrecadado)), stat('Pendente', brl(d.pendente)), stat('Despesas', brl(d.despesas))),
    d.sem_evento && h('p', { class: 'suave' }, 'Os totais incluem lançamentos ainda sem evento (vincule-os em Cobranças e Despesas).'),
    graficos(d),
    h('h2', {}, 'Administrar'), atalhos(''),
    h('h2', {}, 'Eventos'),
    d.eventos.length ? h('div', { class: 'grade-eventos' }, d.eventos.map((e) => {
      const f = e.financeiro;
      return cardEvento(e, `/pages/dashboard.html?evento=${e.id}`, h('span', {}, selo(e.status === 'aberto' ? 'em aberto' : 'finalizado')),
        f ? h('small', {}, e.tipo === 'contribuicao' ? `Arrecadado ${brl(f.arrecadado)} de ${brl(f.previsto)} · Despesas ${brl(f.despesas)}` : `Despesas ${brl(f.despesas)}`)
          : h('small', {}, TIPOS[e.tipo]));
    })) : vazio('Nenhum evento cadastrado.'));
}

async function doEvento() {
  const e = await api(`/dashboard?evento=${encodeURIComponent(eventoId)}`);
  const f = e.financeiro;
  const q = `?evento=${e.id}`;
  const contrib = e.tipo === 'contribuicao';
  render(e.nome, h('a', { class: 'btn sec', href: `/pages/evento.html?id=${e.id}` }, 'Página do evento'),
    capa(e), h('p', {}, selo(e.status === 'aberto' ? 'em aberto' : 'finalizado'), ' ', selo(TIPOS[e.tipo]), ` ${periodo(e)}`),
    h('a', { class: 'card card-saldo', href: `/pages/caixa.html?evento=${e.id}` }, h('strong', {}, 'Saldo do evento'), saldo(e.saldo)),
    h('p', { class: 'botoes' }, h('a', { class: 'btn', href: `/pages/caixa.html?evento=${e.id}&acao=entrada` }, 'Outras entradas'),
      h('a', { class: 'btn sec', href: `/pages/caixa.html?evento=${e.id}` }, 'Extrato e transferências')),
    contrib && !e.financeiro_habilitado && h('button', { class: 'btn', onclick: async () => {
      try { await api(`/eventos/${e.id}/financeiro`, { method: 'POST' }); location.reload(); } catch (err) { aviso(err.message); }
    } }, 'Encaminhar para o financeiro do evento'),
    contrib && e.financeiro_habilitado && [
      h('div', { class: 'grade' }, stat('Previsto', brl(f.previsto)), stat('Arrecadado', brl(f.arrecadado)), stat('Pendente', brl(f.pendente)), stat('Despesas', brl(f.despesas)),
        stat('Pessoas com cobrança', f.pessoas_cobradas), stat('Pagamentos realizados', f.pagamentos_realizados), stat('Parcelas pendentes', f.pagamentos_pendentes), stat('Atrasadas', f.situacao.atrasada)),
      graficos(f), h('h2', {}, 'Movimentações do evento'), atalhos(q)],
    !contrib && [h('div', { class: 'grade' }, stat('Atividades no cronograma', e.itens_cronograma), stat('Imagens', e.imagens), f && stat('Despesas', brl(f.despesas))),
      h('p', { class: 'botoes' }, h('a', { class: 'btn sec', href: `/pages/despesas.html${q}` }, 'Despesas do evento'))]);
}

try {
  await iniciar({ somenteOrganizador: true });
  await (eventoId ? doEvento() : geral());
} catch (e) { falha(e); }
