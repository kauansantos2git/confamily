import { h } from './ui.js';

export const urlMidia = (id) => `/api/midias/${id}`;

export async function enviarArquivo(blob) {
  const res = await fetch('/api/midias', { method: 'POST', body: blob,
    headers: { 'Content-Type': blob.type || 'application/octet-stream', 'X-Requested-With': 'confamily' } })
    .catch(() => { throw new Error('Sem conexão com o servidor.'); });
  const dados = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(dados.erro || 'Não foi possível enviar o arquivo.');
  return dados;
}

/** Reduz fotos grandes (máx. 1600 px) antes do envio. GIF segue como está. */
export async function reduzirImagem(file) {
  if (file.type === 'image/gif') return file;
  const img = await createImageBitmap(file).catch(() => { throw new Error('Formato de imagem não suportado. Use JPG ou PNG.'); });
  const k = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = h('canvas', { width: Math.round(img.width * k), height: Math.round(img.height * k) });
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  img.close();
  return new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.85));
}

/** Passagem automática, bolinhas, toque (rolagem nativa) e arraste com o mouse. */
export function animar(trilho, total) {
  if (total < 2) return h('div', { class: 'galeria' }, trilho);
  const calmo = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const atual = () => Math.round(trilho.scrollLeft / (trilho.clientWidth || 1));
  let pausa = 0;
  const ir = (i) => trilho.scrollTo({ left: ((i + total) % total) * trilho.clientWidth, behavior: calmo ? 'auto' : 'smooth' });
  const segurar = () => { pausa = Date.now() + 8000; };
  let indiceAtivo = 0;
  let quadroPendente = false;
  const pontos = Array.from({ length: total }, (_, i) => h('button', { type: 'button', 'aria-label': `Imagem ${i + 1}`, class: i ? '' : 'ativo', onclick: () => { segurar(); ir(i); } }));
  trilho.addEventListener('scroll', () => {
    if (quadroPendente) return;
    quadroPendente = true;
    requestAnimationFrame(() => {
      quadroPendente = false;
      const proximo = atual();
      if (proximo !== indiceAtivo) {
        pontos[indiceAtivo]?.classList.remove('ativo');
        pontos[proximo]?.classList.add('ativo');
        indiceAtivo = proximo;
      }
    });
  }, { passive: true });
  let x = null;
  let arrastou = false;
  trilho.addEventListener('dragstart', (e) => e.preventDefault());
  trilho.addEventListener('click', (e) => { if (arrastou) { e.preventDefault(); arrastou = false; } });
  trilho.addEventListener('pointerdown', (e) => { segurar(); arrastou = false; if (e.pointerType === 'mouse') { x = e.clientX; e.preventDefault(); } });
  const soltar = (e) => {
    if (x !== null && Math.abs(e.clientX - x) > 40) arrastou = true;
    if (arrastou && x !== null) ir(atual() + (e.clientX < x ? 1 : -1));
    x = null;
  };
  window.addEventListener('pointerup', soltar, { passive: true });
  window.addEventListener('pointercancel', () => { x = null; }, { passive: true });
  if (!calmo) {
    const timer = setInterval(() => { if (!document.hidden && trilho.isConnected && trilho.clientWidth && Date.now() > pausa) ir(atual() + 1); }, 4500);
    window.addEventListener('pagehide', () => clearInterval(timer), { once: true });
  }
  return h('div', { class: 'galeria' }, trilho, h('div', { class: 'pontos' }, pontos));
}

export function carrossel(ids, alt = 'Imagem') {
  if (!ids.length) return null;
  return animar(h('div', { class: 'carrossel' }, ids.map((i, n) => h('div', { class: 'slide escuro' },
    h('img', { class: 'foto', src: urlMidia(i), alt: `${alt} ${n + 1}`, loading: n === 0 ? 'eager' : 'lazy', decoding: 'async', fetchpriority: n === 0 ? 'high' : 'auto' })))), ids.length);
}

/** Editor de lista ordenada de imagens: adicionar, remover e reordenar. `ids()` devolve a ordem atual. */
export function editorImagens(iniciais = [], marcarCapa = false) {
  const ids = [...iniciais];
  const grade = h('div', { class: 'miniaturas' });
  const status = h('p', { class: 'suave' });
  let enviando = 0;
  const desenhar = () => grade.replaceChildren(...ids.map((id, i) => {
    const mover = (d) => { [ids[i], ids[i + d]] = [ids[i + d], ids[i]]; desenhar(); };
    const b = (t, rotulo, fn, off) => h('button', { type: 'button', class: 'btn mini sec', 'aria-label': rotulo, disabled: off, onclick: fn }, t);
    return h('figure', {}, h('img', { src: urlMidia(id), alt: `Imagem ${i + 1}`, loading: 'lazy', decoding: 'async' }), marcarCapa && i === 0 && h('figcaption', {}, 'Capa'),
      h('div', {}, b('←', 'Mover para antes', () => mover(-1), i === 0), b('✕', 'Remover', () => { ids.splice(i, 1); desenhar(); }),
        b('→', 'Mover para depois', () => mover(1), i === ids.length - 1)));
  }));
  const input = h('input', { type: 'file', accept: 'image/*', multiple: true, onchange: async () => {
    const files = [...input.files];
    input.value = '';
    for (const f of files) {
      enviando += 1; status.textContent = 'Enviando imagens…';
      try { ids.push((await enviarArquivo(await reduzirImagem(f))).id); status.textContent = ''; }
      catch (e) { status.textContent = e.message; }
      enviando -= 1; desenhar();
    }
  } });
  desenhar();
  return { el: h('div', {}, grade, h('label', {}, 'Adicionar imagens', input), status),
    ids: () => { if (enviando) throw new Error('Aguarde o envio das imagens.'); return ids; } };
}
