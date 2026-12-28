import { api } from './api.js';
import { iniciar, render, falha, sair, icone } from './layout.js';
import { h, campo, reduzirFoto, dataBR } from './ui.js';

try {
  await iniciar();
  const p = await api('/perfil');
  let { foto } = p;
  const quadro = h('div', { class: 'foto-perfil' });
  const mostrar = () => quadro.replaceChildren(foto ? h('img', { src: foto, alt: 'Sua foto' }) : icone('perfil'));
  mostrar();
  const msg = h('p', { role: 'status', hidden: true });
  const avisar = (texto, ok) => { msg.className = ok ? 'sucesso' : 'erro'; msg.textContent = texto; msg.hidden = false; msg.scrollIntoView({ block: 'nearest' }); };
  const arquivo = h('input', { type: 'file', accept: 'image/*', onchange: async () => {
    try { if (arquivo.files[0]) { foto = await reduzirFoto(arquivo.files[0]); mostrar(); } } catch (e) { avisar(e.message); }
  } });
  const botao = h('button', { class: 'btn', type: 'submit' }, 'Salvar alterações');
  const form = h('form', { class: 'card', novalidate: true }, msg, quadro,
    h('label', {}, 'Alterar foto', arquivo),
    h('p', {}, h('button', { type: 'button', class: 'btn mini sec', onclick: () => { foto = null; arquivo.value = ''; mostrar(); } }, 'Remover foto')), h('br'),
    campo('Nome completo', { name: 'nome_completo', value: p.nome_completo, maxlength: 150 }),
    campo('E-mail (usado no login)', { name: 'email', type: 'email', value: p.email }),
    campo('Senha atual (só para trocar o e-mail)', { name: 'senha_atual', type: 'password', autocomplete: 'current-password' }),
    campo('Telefone', { name: 'telefone', type: 'tel', value: p.telefone || '', maxlength: 30 }),
    campo('Data de nascimento', { name: 'data_nascimento', type: 'date', value: p.data_nascimento || '' }),
    h('p', { class: 'suave' }, `Perfil: ${p.perfil}`, h('br'),
      p.responsavel_nome ? `Responsável financeiro: ${p.responsavel_nome}. Só um organizador pode alterar.` : 'Vínculos financeiros são alterados por um organizador.'),
    h('br'), h('div', { class: 'botoes' }, h('a', { class: 'btn sec', href: '/pages/perfil.html' }, 'Cancelar'), botao));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    botao.disabled = true;
    try {
      await api('/perfil', { method: 'PUT', body: { ...Object.fromEntries(new FormData(form)), foto } });
      avisar('Dados salvos com sucesso.', true);
      document.querySelector('.btn-perfil').replaceChildren(foto ? h('img', { src: foto, alt: '' }) : icone('perfil'));
    } catch (err) { avisar(err.message); }
    botao.disabled = false;
  });
  render('Perfil', null, form, h('h2', {}, 'Conta'),
    h('p', { class: 'botoes' }, h('a', { class: 'btn sec', href: '/pages/senha.html' }, 'Trocar senha'), h('button', { class: 'btn perigo', onclick: sair }, 'Sair')));
} catch (e) { falha(e); }
