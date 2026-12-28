import { api } from './api.js';
import { h, campo } from './ui.js';
import { botaoPerfil } from './layout.js';

const main = document.getElementById('conteudo');
const trocar = document.body.dataset.page === 'senha';
document.body.dataset.page = 'login';

const erro = h('p', { class: 'erro', role: 'alert', hidden: true });
const botao = h('button', { class: 'btn', type: 'submit' }, trocar ? 'Salvar nova senha' : 'Entrar');
const form = h('form', { class: 'card' },
  h('h1', {}, trocar ? 'Trocar senha' : 'Bem-vindo à família'),
  h('p', { class: 'suave' }, trocar ? 'Depois de salvar, entre novamente.' : 'Entre com o seu e-mail e senha.'), h('br'),
  erro,
  trocar
    ? [campo('Senha atual (ou provisória)', { name: 'atual', type: 'password', autocomplete: 'current-password', required: true }),
       campo('Nova senha (mínimo 8 caracteres)', { name: 'nova', type: 'password', autocomplete: 'new-password', required: true, minlength: 8 }),
       campo('Repita a nova senha', { name: 'repita', type: 'password', autocomplete: 'new-password', required: true })]
    : [campo('E-mail', { name: 'email', type: 'email', autocomplete: 'username', required: true }),
       campo('Senha', { name: 'senha', type: 'password', autocomplete: 'current-password', required: true })],
  botao,
  trocar ? h('a', { class: 'btn sec', href: '/' }, 'Voltar') : h('p', { class: 'suave' }, 'Esqueceu a senha? Peça uma nova a um organizador.'));

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  botao.disabled = true;
  erro.hidden = true;
  const d = Object.fromEntries(new FormData(form));
  try {
    if (trocar) {
      if (d.nova !== d.repita) throw new Error('As senhas não conferem.');
      await api('/auth/senha', { method: 'PUT', body: d });
      location.href = '/login.html';
    } else {
      await api('/auth/login', { method: 'POST', body: d });
      location.href = '/';
    }
  } catch (err) {
    erro.textContent = err.message;
    erro.hidden = false;
    botao.disabled = false;
  }
});
if (trocar) {
  api('/auth/me').then((u) => { if (!u.trocar_senha) document.body.prepend(h('div', { class: 'topo-inicio' }, botaoPerfil(u))); }).catch(() => {});
}
main.className = 'login';
main.replaceChildren(h('img', { src: '/assets/images/logo-confamily.png', alt: 'Confamily' }), form);
