import { api } from './api.js';
import { iniciar, falha, icone } from './layout.js';
import { h, aviso } from './ui.js';
import { urlMidia, enviarArquivo, reduzirImagem } from './midia.js';
import { ajustarAoTeclado } from './chat-viewport.js';

const JANELA_EDICAO = 5 * 60000;
const msgs = new Map(); // id → { dados, el }
const fotos = {};
let user;
let euId;
let desvio = 0; // relógio do servidor − relógio do aparelho
let noFim = true; // a pessoa está acompanhando as mensagens recentes?
let novas = 0;
let temAntigas = false;
let buscandoAntigas = false;

const hora = (ms) => new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const duracao = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
function dia(ms) {
  const d = new Date(ms);
  const ontem = new Date(); ontem.setDate(ontem.getDate() - 1);
  if (d.toDateString() === new Date().toDateString()) return 'Hoje';
  if (d.toDateString() === ontem.toDateString()) return 'Ontem';
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
}
const botao = (classe, rotulo, conteudo, onclick) => h('button', { type: 'button', class: classe, 'aria-label': rotulo, title: rotulo, onclick }, conteudo);
/** Tocar no botão não tira o foco do campo, então o teclado continua aberto. */
const semPerderFoco = (el) => { el.addEventListener('pointerdown', (e) => e.preventDefault()); return el; };

/* ---------- estrutura ---------- */
const situacao = h('small', { class: 'chat-situacao', role: 'status' }, 'Carregando…');
const conteudo = h('div', { class: 'chat-conteudo' });
const carregando = h('p', { class: 'chat-nota' }, 'Carregando mensagens…');
const vazio = h('p', { class: 'chat-nota', hidden: true }, 'Ainda não há mensagens. Diga oi para a família!');
const antigas = h('button', { type: 'button', class: 'chat-antigas', hidden: true, onclick: () => carregarAntigas() }, 'Carregar mensagens anteriores');
const itens = h('div', { class: 'chat-itens' });
conteudo.append(antigas, carregando, vazio, itens);
const lista = h('div', { class: 'chat-lista', role: 'log', 'aria-label': 'Mensagens' }, conteudo);
const irFim = semPerderFoco(botao('chat-ir-fim', 'Ir para as mensagens recentes', '↓', () => rolarAoFim()));
irFim.hidden = true;

const campo = h('textarea', { rows: 1, maxlength: 2000, placeholder: 'Mensagem', 'aria-label': 'Mensagem', enterkeyhint: 'enter' });
const enviarBtn = semPerderFoco(h('button', { type: 'submit', class: 'chat-enviar', 'aria-label': 'Enviar', disabled: true }, '➤'));
const maisBtn = semPerderFoco(botao('chat-mais', 'Anexar', '+', () => { menuAnexo.hidden = !menuAnexo.hidden; }));
const erro = h('p', { class: 'chat-erro', role: 'alert', hidden: true });
const faixa = h('div', { class: 'chat-faixa', hidden: true }); // edição, anexo ou gravação

function seletor(rotulo, ic, attrs) {
  const input = h('input', { type: 'file', hidden: true, ...attrs, onchange: async () => {
    const file = input.files[0];
    input.value = '';
    if (!file) return;
    try { anexar(file.type.startsWith('image/') ? await reduzirImagem(file) : file); } catch (e) { mostrarErro(e.message); }
  } });
  return [h('button', { type: 'button', onclick: () => { menuAnexo.hidden = true; input.click(); } }, icone(ic), rotulo), input];
}
const menuAnexo = h('div', { class: 'chat-anexos', hidden: true },
  seletor('Galeria', 'anexo', { accept: 'image/*,video/*' }),
  seletor('Foto', 'camera', { accept: 'image/*', capture: 'environment' }),
  seletor('Vídeo', 'video', { accept: 'video/*', capture: 'environment' }),
  h('button', { type: 'button', onclick: () => { menuAnexo.hidden = true; gravar(); } }, icone('microfone'), 'Áudio'));

const form = h('form', { class: 'chat-compositor', novalidate: true }, erro, menuAnexo, faixa,
  h('div', { class: 'chat-linha' }, maisBtn, campo, enviarBtn));

/* ---------- rolagem ---------- */
const distanciaDoFim = () => lista.scrollHeight - lista.scrollTop - lista.clientHeight;
function rolarAoFim() {
  noFim = true; novas = 0; irFim.hidden = true;
  lista.scrollTop = lista.scrollHeight;
}
function atualizarIrFim() {
  irFim.hidden = noFim;
  irFim.textContent = novas ? `↓ ${novas} ${novas === 1 ? 'nova' : 'novas'}` : '↓';
}
let ultimoTopo = 0;
lista.addEventListener('scroll', () => {
  // Só "solta" do fim quando a pessoa rola para cima; uma imagem carregando não conta.
  noFim = distanciaDoFim() <= 80 || (noFim && lista.scrollTop >= ultimoTopo);
  ultimoTopo = lista.scrollTop;
  if (noFim) novas = 0;
  atualizarIrFim();
  if (lista.scrollTop < 60 && !noFim && temAntigas) carregarAntigas();
}, { passive: true });

// Teclado, rotação e campo crescendo mudam a altura da lista; imagens mudam a do conteúdo.
let alturaLista = 0;
const observador = new ResizeObserver(() => {
  const altura = lista.clientHeight;
  if (noFim) lista.scrollTop = lista.scrollHeight;
  else if (alturaLista && altura !== alturaLista) lista.scrollTop += alturaLista - altura; // mantém a mesma linha embaixo
  alturaLista = altura;
});

/* ---------- mensagens ---------- */
function midia(m) {
  const src = urlMidia(m.midia_id);
  if (m.tipo === 'imagem') return h('a', { href: src, target: '_blank', rel: 'noopener' }, h('img', { class: 'chat-midia', src, alt: 'Imagem enviada' }));
  if (m.tipo === 'video') return h('video', { class: 'chat-midia', src, controls: true, playsinline: true, preload: 'metadata' });
  if (m.tipo === 'audio') return h('div', {}, h('audio', { src, controls: true, preload: 'metadata' }), m.duracao !== null && h('small', {}, `Áudio ${duracao(m.duracao)}`));
  return null;
}
const podeApagar = (m) => m.usuario_id === euId || (user.perfil === 'organizador' && m.autor_perfil !== 'organizador');

function criarEl(m) {
  const minha = m.usuario_id === euId;
  const foto = fotos[m.autor_id];
  return h('div', { class: `chat-msg${minha ? ' minha' : ''}`, 'data-id': m.id },
    h('div', { class: 'chat-dia' }, h('span', {}, dia(m.criado_em))),
    h('div', { class: 'chat-linha-msg' },
      !minha && (foto ? h('img', { class: 'chat-avatar', src: foto, alt: '' }) : h('span', { class: 'chat-avatar' }, m.autor[0].toUpperCase())),
      h('div', { class: 'chat-balao' },
        !minha && h('strong', {}, m.autor),
        midia(m),
        m.texto && h('p', {}, m.texto),
        h('div', { class: 'chat-meta' }, m.editado_em ? 'editada · ' : '', h('time', {}, hora(m.criado_em)),
          podeApagar(m) && semPerderFoco(botao('chat-opcoes', 'Ações da mensagem', '⋯', () => acoes(m.id)))))));
}

/** Separadores de dia e agrupamento de mensagens seguidas, sem recriar os elementos. */
function organizar() {
  let anterior = null;
  for (const el of itens.children) {
    const m = msgs.get(Number(el.dataset.id)).dados;
    const outroDia = !anterior || new Date(anterior.criado_em).toDateString() !== new Date(m.criado_em).toDateString();
    el.querySelector('.chat-dia').hidden = !outroDia;
    el.classList.toggle('seguida', !outroDia && anterior.usuario_id === m.usuario_id && m.criado_em - anterior.criado_em < JANELA_EDICAO);
    anterior = m;
  }
  vazio.hidden = itens.childElementCount > 0;
}

/** Insere ou atualiza uma mensagem na posição certa (ordem pelo id). */
function guardar(m) {
  const atual = msgs.get(m.id);
  if (atual) {
    if (atual.dados.texto === m.texto && atual.dados.editado_em === m.editado_em) return false;
    const el = criarEl(m);
    atual.el.replaceWith(el);
    msgs.set(m.id, { dados: m, el });
    return false;
  }
  const el = criarEl(m);
  let depois = null;
  for (let c = itens.lastElementChild; c && Number(c.dataset.id) > m.id; c = c.previousElementSibling) depois = c;
  itens.insertBefore(el, depois);
  msgs.set(m.id, { dados: m, el });
  return true;
}
function remover(id) {
  msgs.get(id)?.el.remove();
  msgs.delete(id);
  if (editando === id) cancelar();
  organizar();
}
function receber({ mensagem: m, fotos: f }) {
  Object.assign(fotos, f);
  const nova = guardar(m);
  organizar();
  if (!nova) return;
  if (noFim || m.usuario_id === euId) rolarAoFim();
  else { novas += 1; atualizarIrFim(); }
}

async function buscar(antes) {
  const d = await api(antes ? `/chat?antes=${antes}` : '/chat');
  euId = d.eu;
  desvio = d.agora - Date.now();
  Object.assign(fotos, d.fotos);
  return d.mensagens;
}
/** Primeira carga e recuperação do que passou enquanto a conexão esteve fora. */
async function sincronizar() {
  const recebidas = await buscar();
  const primeira = !msgs.size;
  if (recebidas.length) {
    const vivos = new Set(recebidas.map((m) => m.id));
    for (const id of [...msgs.keys()]) if (id >= recebidas[0].id && !vivos.has(id)) remover(id);
  }
  let chegaram = 0;
  recebidas.forEach((m) => { if (guardar(m)) chegaram += 1; });
  if (primeira) temAntigas = recebidas.length === 50;
  antigas.hidden = !temAntigas;
  carregando.remove();
  organizar();
  if (primeira || noFim) rolarAoFim();
  else { novas += chegaram; atualizarIrFim(); }
}
async function carregarAntigas() {
  if (buscandoAntigas || !msgs.size) return;
  buscandoAntigas = true;
  antigas.disabled = true;
  try {
    const recebidas = await buscar(Math.min(...msgs.keys()));
    const antes = lista.scrollHeight;
    const topo = lista.scrollTop;
    lista.style.overflowAnchor = 'none';
    recebidas.forEach(guardar);
    temAntigas = recebidas.length === 50;
    antigas.hidden = !temAntigas;
    organizar();
    lista.scrollTop = topo + (lista.scrollHeight - antes); // a leitura continua no mesmo ponto
    lista.style.overflowAnchor = '';
  } catch (e) { mostrarErro(e.message); }
  antigas.disabled = false;
  buscandoAntigas = false;
}

/* ---------- ações, edição e envio ---------- */
let editando = null;
let anexo = null; // { blob, url, extra, midiaId }
let enviando = false;

function mostrarErro(texto) { erro.textContent = texto; erro.hidden = !texto; }
function ajustarCampo() {
  campo.style.height = 'auto';
  campo.style.height = `${campo.scrollHeight + 2}px`; // o limite vem do CSS (--campo-max)
  enviarBtn.disabled = enviando || (!campo.value.trim() && !anexo);
}
function mostrarFaixa(...filhos) {
  faixa.replaceChildren(...filhos, semPerderFoco(botao('chat-fechar', 'Cancelar', '✕', cancelar)));
  faixa.hidden = false;
}
function cancelar() {
  if (editando !== null) campo.value = '';
  if (anexo) URL.revokeObjectURL(anexo.url);
  editando = null; anexo = null;
  faixa.hidden = true;
  maisBtn.disabled = false;
  mostrarErro('');
  ajustarCampo();
}
function anexar(blob, extra = {}) {
  cancelar();
  const url = URL.createObjectURL(blob);
  const tipo = blob.type.split('/')[0];
  anexo = { blob, url, extra };
  mostrarFaixa(tipo === 'image' ? h('img', { src: url, alt: 'Prévia' }) : h(tipo === 'video' ? 'video' : 'audio', { src: url, controls: true, playsinline: true }),
    tipo === 'audio' ? null : h('span', {}, 'Escreva uma legenda, se quiser'));
  ajustarCampo();
}
function acoes(id) {
  const m = msgs.get(id).dados;
  const editavel = m.usuario_id === euId && m.tipo === 'texto' && Date.now() + desvio - m.criado_em < JANELA_EDICAO;
  const folha = h('dialog', { class: 'chat-acoes' });
  const opcao = (texto, fn, classe = '') => h('button', { type: 'button', class: classe, onclick: () => { folha.close(); fn?.(); } }, texto);
  folha.append(...[
    editavel && opcao('Editar', () => {
      cancelar();
      editando = id;
      campo.value = m.texto;
      maisBtn.disabled = true;
      mostrarFaixa(h('span', {}, 'Editando mensagem'));
      ajustarCampo();
      campo.focus();
    }),
    opcao('Apagar', async () => {
      if (!confirm('Apagar esta mensagem?')) return;
      try { await api(`/chat/${id}`, { method: 'DELETE' }); remover(id); } catch (e) { mostrarErro(e.message); }
    }, 'perigo'),
    opcao('Fechar'),
  ].filter(Boolean));
  folha.addEventListener('close', () => folha.remove());
  folha.addEventListener('click', (e) => { if (e.target === folha) folha.close(); });
  document.body.append(folha);
  folha.showModal();
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const original = campo.value;
  const texto = original.trim();
  const atual = anexo;
  const alvo = editando;
  if (enviando || (!texto && !atual)) return;
  enviando = true;
  menuAnexo.hidden = true;
  mostrarErro('');
  ajustarCampo();
  try {
    let resposta;
    if (alvo !== null) resposta = await api(`/chat/${alvo}`, { method: 'PUT', body: { texto } });
    else if (atual) {
      atual.midiaId = atual.midiaId || (await enviarArquivo(atual.blob)).id;
      resposta = await api('/chat', { method: 'POST', body: { midia_id: atual.midiaId, texto, ...atual.extra } });
    } else resposta = await api('/chat', { method: 'POST', body: { texto } });
    // Só limpa se a pessoa não começou a escrever outra coisa enquanto enviava.
    if (campo.value === original) campo.value = '';
    if (alvo !== null) { editando = null; faixa.hidden = true; maisBtn.disabled = false; }
    if (atual && anexo === atual) { URL.revokeObjectURL(atual.url); anexo = null; faixa.hidden = true; }
    receber(resposta);
    if (alvo === null) rolarAoFim();
  } catch (err) { mostrarErro(err.message); }
  enviando = false;
  ajustarCampo();
});
campo.addEventListener('input', () => { mostrarErro(''); ajustarCampo(); });
campo.addEventListener('focus', () => { menuAnexo.hidden = true; });
campo.addEventListener('keydown', (e) => {
  // No computador, Enter envia; no celular, Enter quebra a linha.
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(pointer: fine)').matches) { e.preventDefault(); form.requestSubmit(); }
});

async function gravar() {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) { mostrarErro('Gravação indisponível. Use https:// (ou localhost) e um navegador atualizado.'); return; }
  let fluxo;
  try { fluxo = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { mostrarErro('Permita o uso do microfone para gravar.'); return; }
  cancelar();
  const partes = [];
  const inicio = Date.now();
  const gravador = new MediaRecorder(fluxo);
  let descartar = false;
  const tempo = h('span', { class: 'chat-gravando' }, 'Gravando 0:00');
  faixa.replaceChildren(tempo,
    h('button', { type: 'button', class: 'chat-texto', onclick: () => { descartar = true; gravador.stop(); } }, 'Descartar'),
    h('button', { type: 'button', class: 'chat-texto forte', onclick: () => gravador.stop() }, 'Concluir'));
  faixa.hidden = false;
  maisBtn.disabled = true;
  const relogio = setInterval(() => {
    const s = Math.round((Date.now() - inicio) / 1000);
    tempo.textContent = `Gravando ${duracao(s)}`;
    if (s >= 300) gravador.stop();
  }, 500);
  gravador.ondataavailable = (e) => partes.push(e.data);
  gravador.onstop = () => {
    clearInterval(relogio);
    fluxo.getTracks().forEach((t) => t.stop());
    faixa.hidden = true;
    maisBtn.disabled = false;
    if (!descartar) anexar(new Blob(partes, { type: (gravador.mimeType || 'audio/webm').split(';')[0] }), { duracao: Math.round((Date.now() - inicio) / 1000) });
  };
  gravador.start();
}

/* ---------- início ---------- */
try {
  user = await iniciar({ semTopo: true });
  const tela = document.getElementById('conteudo');
  tela.className = 'chat-tela';
  tela.replaceChildren(
    h('header', { class: 'chat-topo' },
      botao('chat-voltar', 'Voltar', '←', () => { if (history.length > 1 && document.referrer.startsWith(location.origin)) history.back(); else location.href = '/'; }),
      h('img', { src: '/assets/images/icon-96.png', alt: '' }),
      h('div', {}, h('h1', {}, 'Chat da família'), situacao),
      user.perfil === 'organizador' && h('a', { href: '/pages/participantes.html', 'aria-label': 'Participantes', title: 'Participantes' }, icone('pessoas'))),
    h('div', { class: 'chat-corpo' }, lista, irFim),
    form);
  ajustarAoTeclado(tela, document.querySelector('.menu'));
  observador.observe(lista);
  observador.observe(conteudo);
  ajustarCampo();
  await sincronizar().catch((e) => { carregando.textContent = e.message; });

  const fonte = new EventSource('/api/chat/stream');
  let caiu = false;
  fonte.onmessage = (e) => { const d = JSON.parse(e.data); if (d.acao === 'apagada') remover(d.id); else receber(d); };
  fonte.onerror = () => { caiu = true; situacao.textContent = 'Reconectando…'; };
  fonte.onopen = () => {
    situacao.textContent = 'Toda a família';
    if (caiu) { caiu = false; sincronizar().catch(() => {}); }
  };
  // Celulares suspendem a aba: ao voltar, busca o que chegou.
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sincronizar().catch(() => {}); });
} catch (e) { if (e?.message) falha(e); else aviso('Não foi possível abrir o chat.'); }
