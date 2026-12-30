import { api } from './api.js';
import { iniciar, render, falha, icone } from './layout.js';
import { h, campo, formulario, aviso, vazio, selo, dataBR } from './ui.js';
import { carrossel, editorImagens, urlMidia } from './midia.js';
import { TIPOS, periodo } from './eventos-comum.js';
import { formEvento } from './evento-form.js';
import { formItem } from './cronograma-form.js';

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
    h('div', { class: 'capa-edit' }, carrossel(e.imagens, e.nome) || h('div', { class: 'capa sem grande' }, e.nome),
      org && h('button', { type: 'button', class: 'btn-lapis', 'aria-label': 'Editar imagens', onclick: () => formImagens(e) }, '✎')),
    h('div', { class: 'card' }, h('p', {}, selo(e.status === 'aberto' ? 'em aberto' : 'finalizado'), ' ', selo(TIPOS[e.tipo])),
      info('Data', periodo(e)), info('Check-in', e.checkin), info('Check-out', e.checkout)),
    e.descricao && [h('h2', {}, 'Descrição'), h('div', { class: 'card texto' }, e.descricao)],
    e.regras && [h('h2', { class: 'evento-regras-titulo' }, 'Regras'), h('div', { class: 'card texto evento-regras' }, e.regras)],
    e.itens.length > 0 && h('p', { class: 'botoes evento-cronograma' }, h('a', { class: 'btn', href: `/pages/cronograma.html?id=${e.id}` }, icone('eventos'), ' Cronograma')),
    ...(await financeiro(e) || []),
    org && [h('h2', {}, 'Administração'), h('div', { class: 'botoes' },
      h('button', { class: 'btn sec', onclick: () => formItem(e, null, desenhar) }, '+ Atividade no cronograma'),
      h('button', { class: 'btn sec', onclick: () => acao(() => api(`/eventos/${e.id}/status`, { method: 'PUT', body: { status: e.status === 'aberto' ? 'finalizado' : 'aberto' } })) },
        e.status === 'aberto' ? 'Finalizar evento' : 'Reabrir evento'),
      h('button', { class: 'btn perigo', onclick: async () => {
        if (!confirm('Excluir este evento, suas imagens e cronograma?')) return;
        try { await api(`/eventos/${e.id}`, { method: 'DELETE' }); location.href = '/pages/eventos.html'; } catch (err) { aviso(err.message); }
      } }, 'Excluir evento'))]);
}

// Voltando do cronograma pelo histórico, a tela pode vir da memória do navegador: atualiza.
window.addEventListener('pageshow', (ev) => { if (ev.persisted) desenhar().catch(falha); });

try {
  user = await iniciar();
  org = user.perfil === 'organizador';
  await desenhar();
} catch (e) { falha(e); }
