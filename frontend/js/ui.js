/* Os elementos são criados pelo DOM (sem innerHTML): dados digitados nunca viram HTML. */
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'value' || k === 'checked') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}
export function svg(tag, attrs = {}, ...children) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
  el.append(...children);
  return el;
}

export const brl = (c) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const dataBR = (iso) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '');
export const hoje = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
export const FORMAS = { pix: 'Pix', dinheiro: 'Dinheiro', cartao: 'Cartão', transferencia: 'Transferência' };
export const chave = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');

/** "1.234,56" → 123456. Devolve null se não for um valor válido. */
export function paraCentavos(texto) {
  const s = String(texto).replace(/[R$\s]/g, '');
  if (!/^(\d{1,3}(\.\d{3})+|\d+)(,\d{1,2})?$/.test(s)) return null;
  return Math.round(Number(s.replace(/\./g, '').replace(',', '.')) * 100);
}
export const emReais = (c) => (c / 100).toFixed(2).replace('.', ',');

/** Recorta e reduz a foto para 256 px antes de enviar. */
export async function reduzirFoto(file) {
  const img = await createImageBitmap(file).catch(() => { throw new Error('Não foi possível ler a foto.'); });
  const lado = Math.min(img.width, img.height);
  const c = h('canvas', { width: 256, height: 256 });
  c.getContext('2d').drawImage(img, (img.width - lado) / 2, (img.height - lado) / 2, lado, lado, 0, 0, 256, 256);
  img.close();
  return c.toDataURL('image/jpeg', 0.8);
}

const ROTULOS = { evento_id: 'evento (nº)', valor_centavos: 'valor', data_despesa: 'data', descricao: 'descrição', observacoes: 'observações' };
const mostrar = (k, v) => (k === 'valor_centavos' ? brl(v) : /^\d{4}-\d{2}-\d{2}$/.test(v) ? dataBR(v) : (v ?? '—'));
/** Janela com o histórico de um registro financeiro. */
export function verHistorico(titulo, itens) {
  formulario(titulo, itens.length ? itens.map((a) => {
    const d = a.detalhes ? JSON.parse(a.detalhes) : {};
    const mudou = d.antes && d.depois ? Object.keys(d.depois).filter((k) => String(d.antes[k]) !== String(d.depois[k])) : [];
    return h('div', { class: 'card' }, h('strong', {}, `${a.acao} · ${a.usuario}`),
      h('small', {}, h('br'), `${dataBR(a.criado_em)} ${String(a.criado_em).slice(11, 16)}`, d.motivo ? ` · Motivo: ${d.motivo}` : ''),
      mudou.map((k) => h('small', {}, h('br'), `${ROTULOS[k] || k}: ${mostrar(k, d.antes[k])} → ${mostrar(k, d.depois[k])}`)),
      d.adicionados?.length ? h('small', {}, h('br'), `Pessoas adicionadas: ${d.adicionados.length}`) : null,
      d.removidos?.length ? h('small', {}, h('br'), `Pessoas removidas: ${d.removidos.length}`) : null);
  }) : [h('p', { class: 'vazio' }, 'Sem registros.')], async () => {}, 'Ok');
}

export const selo = (s) => h('span', { class: `selo ${s}` }, s);
export const vazio = (msg) => h('div', { class: 'card vazio' }, msg);
export const campo = (label, attrs) => h('label', {}, label, h('input', attrs));
export const escolha = (label, name, options, value) => h('label', {}, label,
  h('select', { name }, options.map(([v, t]) => h('option', { value: v, selected: String(v) === String(value) }, t))));
export const stat = (label, valor, extra = '') => h('div', { class: `card stat ${extra}` }, h('span', {}, label), h('b', {}, valor));

export function aviso(msg) {
  document.querySelector('.aviso')?.remove();
  const el = h('div', { class: 'aviso', role: 'status' }, msg);
  document.body.append(el);
  setTimeout(() => el.remove(), 3500);
}

/** Abre um formulário em folha/janela. `salvar(dados, form)` pode lançar erro, que aparece no topo. */
export function formulario(titulo, campos, salvar, textoBotao = 'Salvar') {
  const erro = h('p', { class: 'erro', role: 'alert', hidden: true });
  const botao = h('button', { class: 'btn', type: 'submit' }, textoBotao);
  const dialog = h('dialog', {});
  const form = h('form', { novalidate: true }, h('h2', {}, titulo), erro, campos,
    h('div', { class: 'botoes' }, h('button', { class: 'btn sec', type: 'button', onclick: () => dialog.close() }, 'Fechar'), botao));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    botao.disabled = true;
    erro.hidden = true;
    try {
      await salvar(Object.fromEntries(new FormData(form)), form);
      dialog.close();
    } catch (err) {
      erro.textContent = err.message;
      erro.hidden = false;
      dialog.scrollTop = 0;
    } finally {
      botao.disabled = false;
    }
  });
  dialog.append(form);
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}

export const pedirMotivo = (titulo, salvar) => formulario(titulo,
  [h('p', { class: 'suave' }, 'O registro continua no histórico, com o motivo.'), campo('Motivo', { name: 'motivo', maxlength: 300 })],
  (d) => salvar(d.motivo), 'Confirmar');

/** Saldo: vermelho se negativo, branco se zero, verde se positivo. */
export const saldo = (v) => h('span', { class: `saldo ${v < 0 ? 'neg' : v > 0 ? 'pos' : ''}` }, brl(v));
