import { h, svg, brl } from './ui.js';

export function barras(dados) {
  if (!dados.length) return h('p', { class: 'vazio' }, 'Ainda não há pagamentos.');
  const max = Math.max(...dados.map((d) => d.valor));
  const el = svg('svg', { viewBox: '0 0 360 170', class: 'grafico', role: 'img', 'aria-label': 'Arrecadação por mês' });
  dados.forEach((d, i) => {
    const alt = Math.max(3, (d.valor / max) * 120);
    const x = i * 60 + 10;
    const t = (y, s) => svg('text', { x: x + 20, y, 'text-anchor': 'middle' }, s);
    el.append(svg('rect', { x, y: 145 - alt, width: 40, height: alt, rx: 6, fill: '#535680' }, svg('title', {}, brl(d.valor))),
      t(139 - alt, Math.round(d.valor / 100).toLocaleString('pt-BR')), t(162, `${d.mes.slice(5)}/${d.mes.slice(2, 4)}`));
  });
  return el;
}

export function proporcao(situacao) {
  const partes = [['Pagas', situacao.paga, '#535680'], ['Em aberto', situacao.aberta, '#ffcc58'], ['Atrasadas', situacao.atrasada, '#fca258']];
  const total = partes.reduce((s, p) => s + p[1], 0);
  if (!total) return h('p', { class: 'vazio' }, 'Ainda não há cobranças.');
  const el = svg('svg', { viewBox: '0 0 360 30', class: 'grafico', role: 'img', 'aria-label': 'Situação das parcelas' });
  let x = 0;
  partes.forEach(([, n, cor]) => {
    const w = (n / total) * 360;
    el.append(svg('rect', { x, y: 0, width: w, height: 30, fill: cor }));
    x += w;
  });
  return h('div', {}, el, h('p', { class: 'suave' }, partes.map(([nome, n]) => `${nome}: ${n}`).join(' · ')));
}
