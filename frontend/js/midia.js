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
  return new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.85));
}

export function carrossel(ids, alt = 'Imagem') {
  if (!ids.length) return null;
  const trilho = h('div', { class: 'carrossel' }, ids.map((i, n) => h('div', { class: 'slide escuro' },
    h('img', { class: 'foto', src: urlMidia(i), alt: `${alt} ${n + 1}`, loading: 'lazy' }))));
  const ir = (d) => trilho.scrollBy({ left: d * trilho.clientWidth, behavior: 'smooth' });
  return h('div', { class: 'galeria' }, trilho, ids.length > 1 && [
    h('button', { type: 'button', class: 'seta esq', 'aria-label': 'Anterior', onclick: () => ir(-1) }, '‹'),
    h('button', { type: 'button', class: 'seta dir', 'aria-label': 'Próxima', onclick: () => ir(1) }, '›')]);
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
    return h('figure', {}, h('img', { src: urlMidia(id), alt: `Imagem ${i + 1}` }), marcarCapa && i === 0 && h('figcaption', {}, 'Capa'),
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
