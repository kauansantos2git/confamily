import { api } from './api.js';
import { iniciar, falha, icone, ehPagante, EM_BREVE } from './layout.js';
import { h } from './ui.js';
import { animar, urlMidia } from './midia.js';

try {
  const user = await iniciar();
  const org = user.perfil === 'organizador';
  // Fotos de fundo e do carrossel são opcionais e ficam em assets/images/inicio.json.
  const cfg = await fetch('/assets/images/inicio.json').then((r) => r.json()).catch(() => ({}));

  const modulo = (id, nome = EM_BREVE[id], href = `/pages/em-breve.html?m=${id}`, ic = id) => h('a', { class: 'modulo', href },
    icone(ic), h('span', {}, nome), href.includes('em-breve') && h('small', {}, 'em breve'));
  const modulos = [
    modulo('eventos', 'Eventos', '/pages/eventos.html'),
    ehPagante(user) && modulo('financeiro', 'Financeiro', '/pages/financeiro.html'),
    modulo('staff', 'Staff'),
    modulo('familia', 'Família', org ? '/pages/participantes.html' : '/pages/chat.html', 'pessoas'),
    modulo('gincana'),
    modulo('nfc'),
    modulo('alimentacao', 'Alimentação'),
    modulo('lojinha'),
    modulo('comunicados'),
    org && modulo('dashboard', 'Dashboard', '/pages/dashboard.html'),
    org && modulo('cobrancas', 'Cobranças', '/pages/cobrancas.html'),
    org && modulo('pagamentos', 'Pagamentos', '/pages/pagamentos.html'),
    org && modulo('despesas', 'Despesas', '/pages/despesas.html'),
    org && modulo('relatorios', 'Relatórios', '/pages/relatorios.html'),
  ];

  const slides = [h('div', { class: 'slide marca' }, h('img', { src: '/assets/images/logo-confamily.png', alt: 'Confamily', decoding: 'async', fetchpriority: 'high' })),
    ...(cfg.carrossel || []).map((arquivo) => h('div', { class: 'slide' }, h('img', { class: 'foto', src: `/assets/images/${arquivo}`, alt: 'Foto da família', loading: 'lazy', decoding: 'async' })))];
  const extras = await api('/carrossel').catch(() => []);
  slides.push(...extras.filter((i) => i.midia_id).map((i) => {
    const img = h('img', { class: 'foto', src: urlMidia(i.midia_id), alt: i.nome || 'Foto da família', loading: 'lazy', decoding: 'async' });
    return i.evento_id ? h('a', { class: 'slide', href: `/pages/evento.html?id=${i.evento_id}` }, img) : h('div', { class: 'slide' }, img);
  }));
  const trilho = h('div', { class: 'carrossel' }, slides);

  const main = document.getElementById('conteudo');
  if (cfg.fundo) document.body.style.backgroundImage = `linear-gradient(rgba(30,31,52,.72), rgba(30,31,52,.9)), url("/assets/images/${cfg.fundo}")`;
  main.replaceChildren(h('h1', { class: 'so-leitor' }, 'Início'), h('div', { class: 'capa-edit' }, animar(trilho, slides.length), org && h('a', { class: 'btn-lapis', href: '/pages/carrossel.html', 'aria-label': 'Editar carrossel' }, '✎')), h('nav', { class: 'modulos', 'aria-label': 'Módulos' }, modulos.filter(Boolean)));
} catch (e) { falha(e); }
