import { api } from './api.js';
import { iniciar, render, falha } from './layout.js';
import { h, campo, formulario, aviso, vazio, selo, dataBR } from './ui.js';
import { carrossel, editorImagens, urlMidia } from './midia.js';
import { TIPOS, periodo } from './eventos-comum.js';
import { formEvento } from './evento-form.js';

const eventoId = Number(new URLSearchParams(location.search).get('id'));
let org = false;
let user;

async function acao(fn) { try { await fn(); await desenhar(); } catch (e) { aviso(e.message); } }

function formImagens(e) {
  const ed = editorImagens(e.imagens, true);
  formulario('Imagens do evento', [h('p', { class: 'suave' }, 'A primeira imagem é a capa.'), ed.el], async () => {
    await api(`/eventos/${e.id}/imagens`, { method: 'PUT', body: { imagens: ed.ids() } });
    await desenhar();
  });
}

function formItem(e, item = {}) {
  const ed = editorImagens(item.imagens || []);
  formulario(item.id ? 'Editar atividade' : 'Nova atividade', [
    campo('Título', { name: 'titulo', maxlength: 150, value: item.titulo || '' }),
    campo('Dia (opcional)', { name: 'dia', type: 'date', value: item.dia || '' }),
    campo('Horário ou período (opcional)', { name: 'horario', maxlength: 30, value: item.horario || '', placeholder: '08h00 às 09h00' }),
    h('label', {}, 'Texto descritivo', h('textarea', { name: 'texto', rows: 4, maxlength: 5000 }, item.texto || '')),
    ed.el,
  ], async (dados) => {
    await api(item.id ? `/itens/${item.id}` : `/eventos/${e.id}/itens`, { method: item.id ? 'PUT' : 'POST', body: { ...dados, imagens: ed.ids() } });
    await desenhar();
  });
}

function cronograma(e) {
  if (!e.itens.length) return vazio('Cronograma ainda não cadastrado.');
  const mover = (i, d) => acao(() => {
    const ids = e.itens.map((x) => x.id);
    [ids[i], ids[i + d]] = [ids[i + d], ids[i]];
    return api(`/eventos/${e.id}/ordem`, { method: 'PUT', body: { ids } });
  });
  return h('div', { class: 'lista' }, e.itens.map((it, i) => h('article', { class: 'card' },
    (it.dia || it.horario) && h('small', {}, [it.dia && dataBR(it.dia), it.horario].filter(Boolean).join(' · ')),
    h('h3', {}, it.titulo), it.texto && h('p', { class: 'texto' }, it.texto), carrossel(it.imagens, it.titulo),
    org && h('div', { class: 'botoes' },
      h('button', { class: 'btn mini sec', disabled: i === 0, 'aria-label': 'Subir', onclick: () => mover(i, -1) }, '↑'),
      h('button', { class: 'btn mini sec', disabled: i === e.itens.length - 1, 'aria-label': 'Descer', onclick: () => mover(i, 1) }, '↓'),
      h('button', { class: 'btn mini sec', onclick: () => formItem(e, it) }, 'Editar'),
      h('button', { class: 'btn mini perigo', onclick: () => confirm(`Excluir "${it.titulo}"?`) && acao(() => api(`/itens/${it.id}`, { method: 'DELETE' })) }, 'Excluir')))));
}

async function financeiro(e) {
  if (e.tipo !== 'contribuicao') return null;
  const itens = [];
  if (org) {
    itens.push(e.financeiro_em
      ? h('a', { class: 'btn', href: `/pages/dashboard.html?evento=${e.id}` }, 'Abrir financeiro do evento')
      : h('button', { class: 'btn', onclick: () => acao(() => api(`/eventos/${e.id}/financeiro`, { method: 'POST' })) }, 'Encaminhar para o financeiro do evento'));
  }
  if (user.perfil !== 'participante') {
    const meu = (await api('/minha-area')).eventos.find((x) => x.id === e.id);
    if (meu) itens.push(h('a', { class: 'btn sec', href: `/pages/financeiro.html?evento=${e.id}` }, 'Meus valores neste evento'));
    else itens.push(h('p', { class: 'suave' }, 'Você não tem valores neste evento.'));
  } else itens.push(h('p', { class: 'suave' }, 'Este evento exige contribuição. Fale com o seu responsável financeiro.'));
  return [h('h2', {}, 'Financeiro'), h('div', { class: 'botoes' }, itens)];
}

async function desenhar() {
  const e = await api(`/eventos/${eventoId}`);
  const info = (rotulo, valor) => valor && h('p', {}, h('strong', {}, `${rotulo}: `), valor);
  render(e.nome, org && h('button', { class: 'btn', onclick: () => formEvento(e, desenhar) }, 'Editar evento'),
    carrossel(e.imagens, e.nome) || h('div', { class: 'capa sem grande' }, e.nome),
    org && h('p', { class: 'botoes' }, h('button', { class: 'btn mini sec', onclick: () => formImagens(e) }, 'Gerenciar imagens')),
    h('div', { class: 'card' }, h('p', {}, selo(e.status === 'aberto' ? 'em aberto' : 'finalizado'), ' ', selo(TIPOS[e.tipo])),
      info('Data', periodo(e)), info('Check-in', e.checkin), info('Check-out', e.checkout)),
    e.descricao && [h('h2', {}, 'Descrição'), h('div', { class: 'card texto' }, e.descricao)],
    e.regras && [h('h2', {}, 'Regras'), h('div', { class: 'card texto' }, e.regras)],
    h('div', { class: 'titulo' }, h('h2', {}, 'Cronograma'), org && h('button', { class: 'btn mini', onclick: () => formItem(e) }, '+ Atividade')),
    cronograma(e),
    ...(await financeiro(e) || []),
    org && [h('h2', {}, 'Administração'), h('div', { class: 'botoes' },
      h('button', { class: 'btn sec', onclick: () => acao(() => api(`/eventos/${e.id}/status`, { method: 'PUT', body: { status: e.status === 'aberto' ? 'finalizado' : 'aberto' } })) },
        e.status === 'aberto' ? 'Finalizar evento' : 'Reabrir evento'),
      h('button', { class: 'btn perigo', onclick: async () => {
        if (!confirm('Excluir este evento, suas imagens e cronograma?')) return;
        try { await api(`/eventos/${e.id}`, { method: 'DELETE' }); location.href = '/pages/eventos.html'; } catch (err) { aviso(err.message); }
      } }, 'Excluir evento'))]);
}

try {
  user = await iniciar();
  org = user.perfil === 'organizador';
  await desenhar();
} catch (e) { falha(e); }
