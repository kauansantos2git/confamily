import { api } from './api.js';
import { iniciar, render, falha } from './layout.js';
import { h, vazio, selo } from './ui.js';
import { cardEvento, TIPOS } from './eventos-comum.js';
import { formEvento } from './evento-form.js';

try {
  const user = await iniciar();
  const historico = location.hash === '#historico';
  window.addEventListener('hashchange', () => location.reload());
  const eventos = (await api('/eventos')).filter((e) => (e.status === 'finalizado') === historico);
  if (historico) eventos.reverse();
  render(historico ? 'Histórico de eventos' : 'Eventos',
    user.perfil === 'organizador' && h('button', { class: 'btn', onclick: () => formEvento(null, (id) => { location.href = `/pages/evento.html?id=${id}`; }) }, '+ Criar evento'),
    h('div', { class: 'abas' }, h('a', { href: '#abertos', class: historico ? '' : 'ativo' }, 'Em aberto'), h('a', { href: '#historico', class: historico ? 'ativo' : '' }, 'Histórico')),
    eventos.length ? h('div', { class: 'grade-eventos' }, eventos.map((e) => cardEvento(e, `/pages/evento.html?id=${e.id}`,
      h('span', {}, selo(e.status === 'aberto' ? 'em aberto' : 'finalizado'), ' ', selo(TIPOS[e.tipo])))))
      : vazio(historico ? 'Nenhum evento finalizado.' : 'Nenhum evento em aberto.'));
} catch (e) { falha(e); }
