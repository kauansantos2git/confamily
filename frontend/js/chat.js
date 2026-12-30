import { api } from './api.js';
import { iniciar, render, falha, icone, abasFamilia } from './layout.js';
import { h, aviso, formulario } from './ui.js';
import { urlMidia, enviarArquivo, reduzirImagem } from './midia.js';

let user;
let euId;
let desvio = 0; // diferença entre o relógio do servidor e o do aparelho
const fotos = {};
const msgs = new Map();
const lista = h('div', { class: 'conversa', role: 'log' });
const antigas = h('button', { class: 'btn mini sec', hidden: true, onclick: () => carregar(Math.min(...msgs.keys())).catch((e) => aviso(e.message)) }, 'Mensagens anteriores');

const quando = (ms) => new Date(ms).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const duracao = (s) => (s === null ? '' : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);

function balao(m) {
  const minha = m.usuario_id === euId;
  const editavel = minha && m.tipo === 'texto' && Date.now() + desvio - m.criado_em < 5 * 60000;
  const apagavel = minha || (user.perfil === 'organizador' && m.autor_perfil !== 'organizador');
  const corpo = m.tipo === 'imagem' ? h('a', { href: urlMidia(m.midia_id), target: '_blank' }, h('img', { src: urlMidia(m.midia_id), alt: 'Imagem enviada', loading: 'lazy' }))
    : m.tipo === 'video' ? h('video', { src: urlMidia(m.midia_id), controls: true, playsinline: true, preload: 'metadata' })
      : m.tipo === 'audio' ? h('div', {}, h('audio', { src: urlMidia(m.midia_id), controls: true, preload: 'metadata' }), h('small', {}, `Áudio ${duracao(m.duracao)}`)) : null;
  const foto = fotos[m.autor_id];
  return h('div', { class: `msg ${minha ? 'minha' : ''}`, 'data-id': m.id },
    foto ? h('img', { class: 'avatar', src: foto, alt: '' }) : h('span', { class: 'avatar' }, m.autor[0].toUpperCase()),
    h('div', { class: 'balao' }, h('strong', {}, m.autor), corpo, m.texto && h('p', { class: 'texto' }, m.texto),
      h('small', {}, quando(m.criado_em), m.editado_em ? ` · editada ${quando(m.editado_em)}` : ''),
      (editavel || apagavel) && h('details', {}, h('summary', { 'aria-label': 'Ações da mensagem' }, '•••'),
        editavel && h('button', { class: 'btn mini sec', onclick: () => editar(m) }, 'Editar'),
        apagavel && h('button', { class: 'btn mini perigo', onclick: async () => {
          if (!confirm('Apagar esta mensagem?')) return;
          try { await api(`/chat/${m.id}`, { method: 'DELETE' }); remover(m.id); } catch (e) { aviso(e.message); }
        } }, 'Apagar'))));
}

function editar(m) {
  formulario('Editar mensagem', [h('label', {}, 'Mensagem', h('textarea', { name: 'texto', rows: 4, maxlength: 2000 }, m.texto))], async (d) => {
    receber(await api(`/chat/${m.id}`, { method: 'PUT', body: d }));
  });
}

const noFim = () => lista.scrollHeight - lista.scrollTop - lista.clientHeight <= 96;
const rolar = (comportamento = 'auto') => { lista.scrollTo({ top: lista.scrollHeight, behavior: comportamento }); };

// O visualViewport representa a área realmente visível quando o teclado virtual aparece.
const viewport = window.visualViewport;
let tecladoAberto = false;
let atualizacaoViewport = 0;
let focoNoCampo = false;
function atualizarViewport() {
  cancelAnimationFrame(atualizacaoViewport);
  atualizacaoViewport = requestAnimationFrame(() => {
    const altura = viewport?.height || window.innerHeight;
    const deslocamento = viewport?.offsetTop || 0;
    const teclado = focoNoCampo && (window.innerHeight - altura > 100 || altura < window.screen.height * 0.72);
    document.documentElement.style.setProperty('--chat-viewport-height', `${Math.max(240, altura)}px`);
    document.documentElement.style.setProperty('--chat-viewport-offset', `${deslocamento}px`);
    if (teclado !== tecladoAberto) {
      tecladoAberto = teclado;
      document.body.classList.toggle('teclado-aberto', teclado);
    }
  });
}
viewport?.addEventListener('resize', atualizarViewport, { passive: true });
viewport?.addEventListener('scroll', atualizarViewport, { passive: true });
window.addEventListener('resize', atualizarViewport, { passive: true });
window.addEventListener('orientationchange', () => setTimeout(atualizarViewport, 120), { passive: true });

function redimensionarCampo(campo) {
  campo.style.height = 'auto';
  campo.style.height = `${Math.min(campo.scrollHeight, 120)}px`;
}

function receber({ mensagem: m, fotos: f }) {
  Object.assign(fotos, f);
  const estavaNoFim = noFim();
  msgs.set(m.id, m);
  const atual = lista.querySelector(`[data-id="${m.id}"]`);
  if (atual) atual.replaceWith(balao(m));
  else {
    lista.append(balao(m));
    // Mensagens recebidas não tiram o usuário da leitura antiga.
    if (estavaNoFim || m.usuario_id === euId) requestAnimationFrame(() => rolar());
  }
}
function remover(id) { msgs.delete(id); lista.querySelector(`[data-id="${id}"]`)?.remove(); }

async function carregar(antes) {
  const alturaAnterior = lista.scrollHeight;
  const topoAnterior = lista.scrollTop;
  const estavaNoFim = noFim();
  const d = await api(antes ? `/chat?antes=${antes}` : '/chat');
  euId = d.eu;
  desvio = d.agora - Date.now();
  Object.assign(fotos, d.fotos);
  if (!antes) msgs.clear();
  d.mensagens.forEach((m) => msgs.set(m.id, m));
  antigas.hidden = d.mensagens.length < 50;
  lista.replaceChildren(...[...msgs.values()].sort((a, b) => a.id - b.id).map(balao));
  requestAnimationFrame(() => {
    if (antes) {
      // Mantém exatamente a mesma mensagem no mesmo ponto após inserir o histórico.
      lista.scrollTop = topoAnterior + (lista.scrollHeight - alturaAnterior);
    } else if (estavaNoFim || topoAnterior === 0) rolar();
  });
}

/* ---- envio ---- */
const campoTexto = h('textarea', { rows: 1, maxlength: 2000, placeholder: 'Mensagem', 'aria-label': 'Mensagem' });
campoTexto.addEventListener('focus', () => { focoNoCampo = true; atualizarViewport(); });
campoTexto.addEventListener('blur', () => {
  focoNoCampo = false;
  setTimeout(atualizarViewport, 80);
});
campoTexto.addEventListener('input', () => redimensionarCampo(campoTexto));
const botaoEnviar = h('button', { class: 'btn', type: 'submit' }, 'Enviar');

async function enviar(body) { receber(await api('/chat', { method: 'POST', body })); }

/** Mostra a prévia e só envia depois da confirmação. */
function previa(blob, extra = {}) {
  const url = URL.createObjectURL(blob);
  const tipo = blob.type.split('/')[0];
  const el = tipo === 'image' ? h('img', { class: 'previa', src: url, alt: 'Prévia' })
    : h(tipo, { class: 'previa', src: url, controls: true, playsinline: true });
  let midiaId;
  formulario('Enviar arquivo', [el, h('label', {}, 'Legenda (opcional)', h('input', { name: 'texto', maxlength: 2000 }))], async (d) => {
    midiaId = midiaId || (await enviarArquivo(blob)).id;
    await enviar({ midia_id: midiaId, texto: d.texto, ...extra });
  }, 'Enviar').addEventListener('close', () => URL.revokeObjectURL(url));
}

function seletor(rotulo, ic, attrs) {
  const input = h('input', { type: 'file', hidden: true, ...attrs, onchange: async () => {
    const file = input.files[0];
    input.value = '';
    if (!file) return;
    try { previa(file.type.startsWith('image/') ? await reduzirImagem(file) : file); } catch (e) { aviso(e.message); }
  } });
  return [h('button', { type: 'button', class: 'btn-chat', 'aria-label': rotulo, title: rotulo, onclick: () => input.click() }, icone(ic)), input];
}

let gravador = null;
const botaoAudio = h('button', { type: 'button', class: 'btn-chat', 'aria-label': 'Gravar áudio', title: 'Gravar áudio', onclick: gravar }, icone('microfone'));
const gravando = h('p', { class: 'gravando', hidden: true });
async function gravar() {
  if (gravador) { gravador.stop(); return; }
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
    aviso('Gravação indisponível. Use o sistema por https:// (ou localhost) em um navegador atualizado.'); return;
  }
  let fluxo;
  try { fluxo = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { aviso('Permita o uso do microfone para gravar.'); return; }
  const partes = [];
  const inicio = Date.now();
  gravador = new MediaRecorder(fluxo);
  const relogio = setInterval(() => {
    const s = Math.round((Date.now() - inicio) / 1000);
    gravando.textContent = `Gravando ${duracao(s)} — toque no microfone para encerrar`;
    if (s >= 300) gravador.stop();
  }, 500);
  gravando.hidden = false;
  gravando.textContent = 'Gravando…';
  botaoAudio.classList.add('ativo');
  gravador.ondataavailable = (e) => partes.push(e.data);
  gravador.onstop = () => {
    clearInterval(relogio);
    fluxo.getTracks().forEach((t) => t.stop());
    const tipo = (gravador.mimeType || 'audio/webm').split(';')[0];
    gravador = null;
    gravando.hidden = true;
    botaoAudio.classList.remove('ativo');
    previa(new Blob(partes, { type: tipo }), { duracao: Math.round((Date.now() - inicio) / 1000) });
  };
  gravador.start();
}

const form = h('form', { class: 'compositor' }, gravando,
  h('div', { class: 'anexos' },
    seletor('Enviar foto ou vídeo', 'anexo', { accept: 'image/*,video/*' }),
    seletor('Tirar foto', 'camera', { accept: 'image/*', capture: 'environment' }),
    seletor('Gravar vídeo', 'video', { accept: 'video/*', capture: 'environment' }),
    botaoAudio),
  h('div', { class: 'linha' }, campoTexto, botaoEnviar));
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const texto = campoTexto.value.trim();
  if (!texto) return;
  botaoEnviar.disabled = true;
  try { await enviar({ texto }); campoTexto.value = ''; redimensionarCampo(campoTexto); } catch (err) { aviso(err.message); }
  botaoEnviar.disabled = false;
});

try {
  user = await iniciar();
  render('Família', null, abasFamilia(user, 'chat'), antigas, lista, form);
  atualizarViewport();
  await carregar();
  requestAnimationFrame(() => rolar());
  const fonte = new EventSource('/api/chat/stream');
  let caiu = false;
  fonte.onmessage = (e) => { const d = JSON.parse(e.data); if (d.acao === 'apagada') remover(d.id); else receber(d); };
  fonte.onerror = () => { caiu = true; };
  fonte.onopen = () => { if (caiu) { caiu = false; carregar().catch(() => {}); } }; // recupera o que passou
  // tira o "Editar" quando os 5 minutos vencem
  setInterval(() => lista.querySelectorAll('.msg.minha').forEach((el) => {
    const m = msgs.get(Number(el.dataset.id));
    if (m && !el.querySelector('details[open]') && Date.now() + desvio - m.criado_em >= 5 * 60000 && el.querySelector('details .sec')) el.replaceWith(balao(m));
  }), 15000);
} catch (e) { falha(e); }
