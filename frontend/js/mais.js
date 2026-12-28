import { iniciar, render, falha, EM_BREVE } from './layout.js';
import { h } from './ui.js';

try {
  await iniciar();
  const nome = EM_BREVE[new URLSearchParams(location.search).get('m')] || 'Módulo';
  render(nome, null, h('div', { class: 'card vazio' }, 'Este módulo está em desenvolvimento e chegará nas próximas etapas.'),
    h('p', {}, h('a', { class: 'btn sec', href: '/' }, 'Voltar ao início')));
} catch (e) { falha(e); }
