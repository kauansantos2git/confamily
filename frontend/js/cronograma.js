import { api } from './api.js';
import { iniciar, render, falha, icone } from './layout.js';
import { h, svg, vazio, aviso, dataBR } from './ui.js';
import { carrossel } from './midia.js';
import { periodo } from './eventos-comum.js';
import { formItem } from './cronograma-form.js';

const eventoId = Number(new URLSearchParams(location.search).get('id'));
const SEM_DATA = '';
let org = false;
let diaAtual = null;

const curta = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : 'Sem data');
const semana = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '');
const hoje = () => new Date().toLocaleDateString('en-CA');

/** Minutos do primeiro horário escrito ("08h", "8:30", "14h00 às 15h"). Sem horário vai para o fim. */
function minutos(horario) {
  const m = /(\d{1,2})\s*(?:h|:)\s*(\d{2})?/i.exec(horario || '');
  return m && Number(m[1]) < 24 ? Number(m[1]) * 60 + Number(m[2] || 0) : 1e4;
}

/** Todos os dias do evento, mais dias fora do período que já tenham atividade (nada fica escondido). */
function diasDe(e) {
  const dias = new Set();
  for (let t = Date.parse(e.data_inicio); t <= Date.parse(e.data_fim) && dias.size < 90; t += 86400000) dias.add(new Date(t).toISOString().slice(0, 10));
  e.itens.forEach((i) => i.dia && dias.add(i.dia));
  const lista = [...dias].sort();
  if (lista.length > 1 && e.itens.some((i) => !i.dia)) lista.push(SEM_DATA);
  return lista;
}

async function acao(fn) { try { await fn(); await desenhar(); } catch (err) { aviso(err.message); } }

function cartao(e, item, vizinhos, unico) {
  const dia = item.dia || (unico ? e.data_inicio : SEM_DATA);
  const corpo = h('div', { class: 'atividade-conteudo' });
  const painel = h('div', { class: 'atividade-painel', id: `atividade-${item.id}`, inert: true }, corpo);
  const topo = h('button', { type: 'button', class: 'atividade-topo', 'aria-expanded': 'false', 'aria-controls': `atividade-${item.id}` },
    h('span', { class: 'atividade-hora' }, icone('relogio'), h('span', {}, item.horario || 'A definir')),
    h('span', { class: 'atividade-nome' }, h('strong', {}, item.titulo), h('small', {}, dia ? dataBR(dia) : 'Sem data')),
    svg('svg', { class: 'atividade-seta', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'aria-hidden': 'true' }, svg('path', { d: 'M6 9l6 6 6-6' })));

  // Só reordena o que tem o mesmo horário; o resto segue o relógio.
  const trocar = (outro) => acao(() => {
    const ids = e.itens.map((x) => x.id);
    const a = ids.indexOf(item.id);
    const b = ids.indexOf(outro.id);
    [ids[a], ids[b]] = [ids[b], ids[a]];
    return api(`/eventos/${e.id}/ordem`, { method: 'PUT', body: { ids } });
  });
  const [antes, depois] = vizinhos.map((v) => (v && minutos(v.horario) === minutos(item.horario) ? v : null));

  /** O conteúdo (e as imagens) só é montado na primeira abertura. */
  const montar = () => {
    if (corpo.childNodes.length) return;
    const botao = (texto, fn, classe = 'sec') => h('button', { type: 'button', class: `btn mini ${classe}`, onclick: fn }, texto);
    corpo.append(h('div', { class: 'atividade-detalhe' }, ...[
      item.texto && h('p', { class: 'texto' }, item.texto),
      carrossel(item.imagens, item.titulo),
      !item.texto && !item.imagens.length && h('p', { class: 'suave' }, 'Sem descrição ou imagens.'),
      org && h('div', { class: 'botoes' },
        antes && botao('↑ Subir', () => trocar(antes)), depois && botao('↓ Descer', () => trocar(depois)),
        botao('Editar', () => formItem(e, item, desenhar)),
        botao('Excluir', () => confirm(`Excluir "${item.titulo}"?`) && acao(() => api(`/itens/${item.id}`, { method: 'DELETE' })), 'perigo')),
    ].filter(Boolean)));
  };
  const card = h('article', { class: 'atividade' }, topo, painel);
  const fechar = () => { card.classList.remove('aberta'); topo.setAttribute('aria-expanded', 'false'); painel.inert = true; };
  topo.addEventListener('click', () => {
    const abrir = !card.classList.contains('aberta');
    card.parentElement.querySelectorAll('.aberta').forEach((c) => c.fechar());
    if (!abrir) return;
    montar();
    card.classList.add('aberta');
    topo.setAttribute('aria-expanded', 'true');
    painel.inert = false;
  });
  card.fechar = fechar;
  return card;
}

async function desenhar() {
  const e = await api(`/eventos/${eventoId}`);
  const dias = diasDe(e);
  const unico = dias.length < 2;
  if (!dias.includes(diaAtual)) diaAtual = dias.includes(hoje()) ? hoje() : (dias.find((d) => e.itens.some((i) => i.dia === d)) ?? dias[0]);

  const lista = h('div', { class: 'atividades' });
  const listar = () => {
    const doDia = e.itens.filter((i) => unico || (i.dia || SEM_DATA) === diaAtual)
      .sort((a, b) => (a.dia || e.data_inicio).localeCompare(b.dia || e.data_inicio) || minutos(a.horario) - minutos(b.horario));
    lista.replaceChildren(...(doDia.length ? doDia.map((it, i) => cartao(e, it, [doDia[i - 1], doDia[i + 1]], unico))
      : [vazio(e.itens.length ? 'Nenhuma atividade neste dia.' : 'Nenhuma atividade cadastrada.')]));
  };
  const barra = !unico && h('div', { class: 'dias', role: 'group', 'aria-label': 'Dias do evento' }, dias.map((d) => h('button', {
    type: 'button', class: d === diaAtual ? 'ativo' : '', 'aria-pressed': String(d === diaAtual),
    onclick: (ev) => {
      diaAtual = d;
      barra.querySelectorAll('button').forEach((b) => { const sim = b === ev.currentTarget; b.classList.toggle('ativo', sim); b.setAttribute('aria-pressed', String(sim)); });
      listar(); // os cartões novos nascem fechados
    },
  }, d ? h('small', {}, semana(d)) : null, curta(d))));

  listar();
  render('Cronograma', org && h('button', { type: 'button', class: 'btn mini', onclick: () => formItem(e, null, desenhar) }, '+ Atividade'),
    h('p', { class: 'cronograma-evento' }, `${e.nome} · ${periodo(e)}`), barra, lista);
  if (barra) barra.querySelector('.ativo')?.scrollIntoView({ block: 'nearest', inline: 'center' });
}

try {
  const user = await iniciar({ voltarPara: `/pages/evento.html?id=${eventoId}` });
  org = user.perfil === 'organizador';
  await desenhar();
} catch (err) { falha(err); }
