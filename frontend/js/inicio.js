import { api } from './api.js';
import { iniciar, falha, icone, ehPagante, EM_BREVE } from './layout.js';
import { h } from './ui.js';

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

  const slides = [h('div', { class: 'slide marca' }, h('img', { src: '/assets/images/logo-confamily.png', alt: 'Confamily' })),
    ...(cfg.carrossel || []).map((arquivo) => h('div', { class: 'slide' }, h('img', { class: 'foto', src: `/assets/images/${arquivo}`, alt: 'Foto da família' })))];
  const pontos = slides.length > 1 ? h('div', { class: 'pontos' }, slides.map((_, i) => h('button', { type: 'button', 'aria-label': `Imagem ${i + 1}`, class: i ? '' : 'ativo' }))) : null;
  const trilho = h('div', { class: 'carrossel' }, slides);
  pontos?.childNodes.forEach((b, i) => b.addEventListener('click', () => trilho.scrollTo({ left: i * trilho.clientWidth, behavior: 'smooth' })));
  trilho.addEventListener('scroll', () => {
    const atual = Math.round(trilho.scrollLeft / trilho.clientWidth);
    pontos?.childNodes.forEach((b, i) => b.classList.toggle('ativo', i === atual));
  });

  const main = document.getElementById('conteudo');
  if (cfg.fundo) document.body.style.backgroundImage = `linear-gradient(rgba(30,31,52,.72), rgba(30,31,52,.9)), url("/assets/images/${cfg.fundo}")`;
  main.replaceChildren(h('h1', { class: 'so-leitor' }, 'Início'), h('div', {}, trilho, pontos), h('nav', { class: 'modulos', 'aria-label': 'Módulos' }, modulos.filter(Boolean)));
} catch (e) { falha(e); }
