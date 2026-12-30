import { api } from './api.js';
import { iniciar, render, falha } from './layout.js';
import { h, aviso } from './ui.js';
import { urlMidia, enviarArquivo, reduzirImagem } from './midia.js';

try {
  await iniciar({ somenteOrganizador: true });
  const [itens, eventos] = await Promise.all([api('/carrossel'), api('/eventos')]);
  const grade = h('div', { class: 'miniaturas' });
  const botao = (texto, rotulo, fn, off) => h('button', { type: 'button', class: 'btn mini sec', 'aria-label': rotulo, disabled: off, onclick: fn }, texto);
  const desenhar = () => grade.replaceChildren(
    h('figure', {}, h('img', { src: '/assets/images/logo-confamily.png', alt: 'Logo', class: 'logo-fixa', decoding: 'async' }), h('figcaption', {}, 'Logo (fixa)')),
    ...itens.map((item, i) => {
      const mover = (d) => { [itens[i], itens[i + d]] = [itens[i + d], itens[i]]; desenhar(); };
      return h('figure', {}, item.midia_id ? h('img', { src: urlMidia(item.midia_id), alt: `Imagem ${i + 2}`, loading: 'lazy', decoding: 'async' }) : h('p', {}, 'Evento sem capa'),
        h('figcaption', {}, item.nome || 'Imagem'),
        h('div', {}, botao('←', 'Mover para antes', () => mover(-1), i === 0), botao('✕', 'Remover', () => { itens.splice(i, 1); desenhar(); }),
          botao('→', 'Mover para depois', () => mover(1), i === itens.length - 1)));
    }));
  const arquivo = h('input', { type: 'file', accept: 'image/*', multiple: true, onchange: async () => {
    const files = [...arquivo.files];
    arquivo.value = '';
    salvar.disabled = true;
    try {
      for (const f of files) { itens.push({ midia_id: (await enviarArquivo(await reduzirImagem(f))).id }); desenhar(); }
    } catch (e) { aviso(e.message); }
    salvar.disabled = false;
  } });
  const capas = h('select', { onchange: () => {
    const e = eventos.find((x) => String(x.id) === capas.value);
    if (e && !itens.some((i) => i.evento_id === e.id)) { itens.push({ evento_id: e.id, midia_id: e.capa_id, nome: e.nome }); desenhar(); }
    capas.value = '';
  } }, h('option', { value: '' }, 'Escolha um evento'),
  eventos.filter((e) => e.status === 'aberto' && e.capa_id).map((e) => h('option', { value: e.id }, e.nome)));
  const salvar = h('button', { class: 'btn', onclick: async () => {
    try {
      await api('/carrossel', { method: 'PUT', body: { itens: itens.map((i) => (i.evento_id ? { evento_id: i.evento_id } : { midia_id: i.midia_id })) } });
      aviso('Carrossel salvo.');
    } catch (e) { aviso(e.message); }
  } }, 'Salvar');
  desenhar();
  render('Editar carrossel', salvar, h('label', {}, 'Adicionar imagens', arquivo), h('label', {}, 'Importar capa de evento', capas), grade);
} catch (e) { falha(e); }
