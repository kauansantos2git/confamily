import { api } from './api.js';
import { h, svg } from './ui.js';

export const ICONES = {
  inicio: 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10',
  financeiro: 'M4 7V5a2 2 0 012-2h11v4M4 7h15a2 2 0 012 2v10a2 2 0 01-2 2H6a2 2 0 01-2-2zM16 14h.01',
  pessoas: 'M9 11a4 4 0 100-8 4 4 0 000 8zM2 21c0-4 3-6 7-6s7 2 7 6M17 4a4 4 0 010 7M18 15c3 1 4 3 4 6',
  dashboard: 'M4 20V11M10 20V4M16 20v-6M22 20H2',
  perfil: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c0-4 4-6 8-6s8 2 8 6',
  microfone: 'M12 3a3 3 0 00-3 3v5a3 3 0 006 0V6a3 3 0 00-3-3zM6 11a6 6 0 0012 0M12 17v4M8 21h8',
  camera: 'M4 8h4l2-3h4l2 3h4v11H4zM12 16a3 3 0 100-6 3 3 0 000 6z',
  video: 'M3 6h12v12H3zM15 10l6-3v10l-6-3',
  anexo: 'M4 4h16v16H4zM4 16l5-5 5 5 2-2 4 4M9 9h.01',
  relogio: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3 2',
  eventos: 'M4 6h16v15H4zM4 10h16M8 3v5M16 3v5M8 14h2M14 14h2M8 18h2',
  staff: 'M10 6h11M10 12h11M10 18h11M3 6l1.5 1.5L7 5M3 12l1.5 1.5L7 11M3 18l1.5 1.5L7 17',
  alimentacao: 'M6 3v7a2 2 0 004 0V3M8 3v18M18 3c-2 1-3 4-3 8h3v10',
  gincana: 'M7 4h10v5a5 5 0 01-10 0zM7 6H4a3 3 0 003 4M17 6h3a3 3 0 01-3 4M12 14v4M8 21h8M9 18h6',
  nfc: 'M5 9a5 5 0 010 6M9 6a10 10 0 010 12M13 3a15 15 0 010 18',
  lojinha: 'M5 8h14l-1 13H6zM9 8V6a3 3 0 016 0v2',
  comunicados: 'M3 10v4h3l8 5V5l-8 5zM18 9a5 5 0 010 6M7 14l1 6h3',
  cobrancas: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
  pagamentos: 'M3 6h18v12H3zM12 15a3 3 0 100-6 3 3 0 000 6zM6 9h.01M18 15h.01',
  despesas: 'M12 3v12M7 10l5 5 5-5M4 21h16',
  relatorios: 'M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h7',
};
export const icone = (n) => svg('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.7', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
  svg('path', { d: ICONES[n] }));

export const EM_BREVE = { staff: 'Staff / Organização', alimentacao: 'Alimentação / Mercado', gincana: 'Gincana', nfc: 'NFC', lojinha: 'Lojinha', comunicados: 'Comunicados' };

/** Família = participantes (só organizador) + chat (todos). */
export const abasFamilia = (user, ativa) => h('div', { class: 'abas' },
  user.perfil === 'organizador' && h('a', { href: '/pages/participantes.html', class: ativa === 'participantes' ? 'ativo' : '' }, 'Participantes'),
  h('a', { href: '/pages/chat.html', class: ativa === 'chat' ? 'ativo' : '' }, 'Chat'));

export const ehPagante = (user) => user.perfil !== 'participante';

export function itensMenu(user) {
  const org = user.perfil === 'organizador';
  return [
    ['/', 'Início', 'inicio', 'inicio'],
    org ? ['/pages/participantes.html', 'Família', 'pessoas', 'participantes'] : ['/pages/chat.html', 'Família', 'pessoas', 'chat'],
    ehPagante(user) && ['/pages/financeiro.html', 'Financeiro', 'financeiro', 'financeiro'],
    org && ['/pages/dashboard.html', 'Dashboard', 'dashboard', 'dashboard'],
    ['/pages/perfil.html', 'Perfil', 'perfil', 'perfil'],
    ['/pages/eventos.html', 'Eventos', 'eventos', 'eventos', 'so-pc'],
    org && ['/pages/cobrancas.html', 'Cobranças', 'cobrancas', 'cobrancas', 'so-pc'],
    org && ['/pages/pagamentos.html', 'Pagamentos', 'pagamentos', 'pagamentos', 'so-pc'],
    org && ['/pages/despesas.html', 'Despesas', 'despesas', 'despesas', 'so-pc'],
    org && ['/pages/relatorios.html', 'Relatórios', 'relatorios', 'relatorios', 'so-pc'],
  ].filter(Boolean);
}

export const botaoPerfil = (user) => h('a', { class: 'btn-perfil', href: '/pages/perfil.html', 'aria-label': 'Abrir meu perfil' },
  user.foto ? h('img', { src: user.foto, alt: '' }) : icone('perfil'));

/** Confere a sessão, monta cabeçalho e menu. As permissões de verdade ficam no backend. */
export async function iniciar({ somenteOrganizador = false, somentePagante = false, voltarPara = null } = {}) {
  const user = await api('/auth/me');
  const page = document.body.dataset.page;
  if (user.trocar_senha) { location.href = '/pages/senha.html'; return new Promise(() => {}); }
  if ((somenteOrganizador && user.perfil !== 'organizador') || (somentePagante && !ehPagante(user))) {
    location.href = '/'; return new Promise(() => {});
  }
  const sub = ['cobrancas', 'pagamentos', 'despesas', 'relatorios'].includes(page);
  const ativo = (p) => p === page || (page === 'chat' && p === 'participantes') || ((page === 'evento' || page === 'cronograma') && p === 'eventos') || (sub && p === 'dashboard' && window.innerWidth < 900);
  const topo = page === 'inicio'
    ? h('div', { class: 'topo-inicio' }, botaoPerfil(user))
    : h('header', { class: 'topo' },
      h('button', { type: 'button', class: 'btn-voltar', 'aria-label': 'Voltar', onclick: () => {
        const anterior = location.origin + (voltarPara || '');
        if (history.length > 1 && document.referrer.startsWith(anterior)) history.back(); else location.href = voltarPara || '/';
      } }, '←'),
      h('a', { href: '/' }, h('img', { src: '/assets/images/logo-confamily.png', alt: 'Confamily' })), botaoPerfil(user));
  document.body.prepend(topo,
    h('nav', { class: 'menu', 'aria-label': 'Navegação principal' }, itensMenu(user).map(([href, nome, ic, p, cls]) =>
      h('a', { href, class: `${cls || ''} ${ativo(p) ? 'ativo' : ''}` }, icone(ic), nome))),
  );
  return user;
}

export function render(titulo, acao, ...conteudo) {
  const main = document.getElementById('conteudo');
  main.replaceChildren(h('div', { class: 'titulo' }, h('h1', {}, titulo), acao || ''), ...conteudo.flat().filter(Boolean));
}
export function falha(err) {
  document.getElementById('conteudo').replaceChildren(h('p', { class: 'erro' }, err.message));
}
export const sair = async () => { await api('/auth/logout', { method: 'POST' }); location.href = '/login.html'; };
