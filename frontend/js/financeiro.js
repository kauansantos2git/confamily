import { api } from './api.js';
import { iniciar, render, falha } from './layout.js';
import { h, stat, brl, dataBR, selo, vazio } from './ui.js';
import { historico } from './historico.js';
import { cardEvento } from './eventos-comum.js';

const evento = new URLSearchParams(location.search).get('evento');
const totais = (d) => h('div', { class: 'grade' }, stat('Total pendente', brl(d.pendente), 'destaque'), stat('Total devido', brl(d.devido)), stat('Total pago', brl(d.pago)));
const parcela = (p, valor) => h('div', { class: 'card item' },
  h('div', { class: 'info' }, h('strong', {}, `${dataBR(p.vencimento)} · ${p.participante}`), h('small', {}, `${p.descricao} ${p.numero}/${p.num_parcelas}`), h('br'), selo(p.status)),
  h('div', { class: 'valor' }, brl(valor)));

async function lista() {
  const d = await api('/minha-area');
  render('Financeiro', null, totais(d), h('h2', {}, 'Por evento'),
    d.eventos.length ? h('div', { class: 'grade-eventos' }, d.eventos.map((e) => cardEvento(e, `/pages/financeiro.html?evento=${e.id}`,
      h('small', {}, `Devido ${brl(e.devido)} · Pago ${brl(e.pago)}`), h('strong', {}, `Pendente ${brl(e.pendente)}`))))
      : vazio('Você não tem valores em nenhum evento.'));
}

async function detalhe(user) {
  const d = await api(`/minha-area?evento=${encodeURIComponent(evento)}`);
  const proximos = h('div', { class: 'lista' });
  const todas = h('div', { class: 'lista' });
  const desenhar = (pessoa) => {
    const meus = (l) => l.filter((p) => !pessoa || p.participante_id === pessoa);
    const prox = meus(d.proximos);
    proximos.replaceChildren(...(prox.length ? prox.map((p) => parcela(p, p.saldo_centavos)) : [vazio('Tudo em dia!')]));
    todas.replaceChildren(...meus(d.parcelas).map((p) => parcela(p, p.valor_centavos)));
  };
  const filtro = d.pessoas.length > 1 && h('label', {}, 'Mostrar parcelas de',
    h('select', { onchange: (ev) => desenhar(Number(ev.target.value)) }, h('option', { value: '' }, 'Todos'),
      d.pessoas.map((p) => h('option', { value: p.id }, p.id === user.participante_id ? `Eu (${p.nome})` : p.nome))));
  desenhar(0);
  render('Financeiro', h('a', { class: 'btn sec', href: '/pages/financeiro.html' }, 'Todos os eventos'),
    h('p', { class: 'subtitulo' }, d.nome), totais(d),
    h('h2', {}, d.pessoas.length > 1 ? 'Você e seus dependentes' : 'Sua situação'),
    h('div', { class: 'lista' }, d.pessoas.map((p) => h('div', { class: 'card item' },
      h('div', { class: 'info' }, h('strong', {}, p.nome), h('small', {}, `Pago ${brl(p.pago)} de ${brl(p.devido)}`), h('br'),
        p.atrasadas ? selo('atrasada') : p.pendente ? selo('aberta') : p.devido ? selo('paga') : h('small', {}, 'Sem cobranças')),
      h('div', { class: 'valor' }, brl(p.pendente))))),
    filtro, h('h2', {}, 'Próximos vencimentos'), proximos, h('h2', {}, 'Cobranças e parcelas'), todas,
    h('h2', {}, 'Histórico de pagamentos'), historico(d.historico));
}

try {
  const user = await iniciar({ somentePagante: true });
  await (evento === null ? lista() : detalhe(user));
} catch (e) { falha(e); }
