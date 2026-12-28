import { api } from './api.js';
import { iniciar, render, falha, abasFamilia } from './layout.js';
import { h, campo, escolha, formulario, aviso, vazio, selo, reduzirFoto } from './ui.js';

let pessoas = [];
let user;
const busca = h('input', { type: 'search', placeholder: 'Buscar por nome', 'aria-label': 'Buscar', oninput: () => desenhar() });
const filtro = h('select', { 'aria-label': 'Filtrar', onchange: () => desenhar() },
  [['', 'Todos'], ['pagante', 'Pagantes'], ['organizador', 'Organizadores'], ['participante', 'Participantes'], ['inativo', 'Inativos']]
    .map(([v, t]) => h('option', { value: v }, t)));
const lista = h('div', { class: 'lista' });

async function carregar() { pessoas = await api('/participantes'); desenhar(); }

function editar(p = {}) {
  formulario(p.id ? 'Editar cadastro' : 'Novo familiar', [
    campo('Nome completo', { name: 'nome_completo', maxlength: 150, value: p.nome_completo || '' }),
    campo('Data de nascimento', { name: 'data_nascimento', type: 'date', value: p.data_nascimento || '' }),
    campo('Telefone', { name: 'telefone', type: 'tel', maxlength: 30, value: p.telefone || '' }),
    escolha('Perfil', 'perfil', [['participante', 'Participante'], ['pagante', 'Pagante'], ['organizador', 'Organizador']], p.perfil),
    escolha('Situação', 'situacao', [['ativo', 'Ativo'], ['inativo', 'Inativo']], p.situacao),
    campo('Observações', { name: 'observacoes', maxlength: 500, value: p.observacoes || '' }),
    campo('Foto (opcional)', { name: 'arquivo', type: 'file', accept: 'image/*' }),
    p.foto && h('label', { class: 'linha-check' }, h('input', { type: 'checkbox', name: 'remover_foto' }), h('span', {}, 'Remover foto atual')),
  ], async (d, form) => {
    const file = form.elements.arquivo.files[0];
    const foto = file ? await reduzirFoto(file) : (d.remover_foto ? null : p.foto);
    delete d.arquivo;
    await api(p.id ? `/participantes/${p.id}` : '/participantes', { method: p.id ? 'PUT' : 'POST', body: { ...d, foto } });
    aviso('Cadastro salvo.');
    await carregar();
  });
}

async function vincular(dependenteId, paganteId) {
  await api(`/participantes/${dependenteId}/responsavel`, { method: 'PUT', body: { pagante_id: paganteId } });
  await carregar();
}

function dependentes(g) {
  const meus = h('div', { class: 'lista' });
  const select = h('select', { name: 'novo' });
  const atualizar = () => {
    const deps = pessoas.filter((p) => p.pagante_id === g.id);
    meus.replaceChildren(...(deps.length ? deps.map((p) => h('div', { class: 'item' }, h('span', { class: 'info' }, p.nome_completo),
      h('button', { type: 'button', class: 'btn mini perigo', onclick: async () => {
        try { await vincular(p.id, null); atualizar(); } catch (e) { aviso(e.message); }
      } }, 'Desvincular'))) : [h('p', { class: 'suave' }, 'Nenhum dependente.')]));
    select.replaceChildren(h('option', { value: '' }, 'Escolha um familiar'),
      ...pessoas.filter((p) => p.id !== g.id && p.pagante_id !== g.id && p.situacao === 'ativo').map((p) =>
        h('option', { value: p.id }, p.responsavel_nome ? `${p.nome_completo} (hoje: ${p.responsavel_nome})` : p.nome_completo)));
  };
  atualizar();
  const dialog = formulario(`Dependentes de ${g.nome_completo}`, [
    meus,
    h('label', {}, 'Vincular dependente', select),
    h('p', { class: 'suave' }, 'As parcelas em aberto passam para o responsável atual. Pagamentos já feitos continuam no histórico de quem pagou.'),
    h('br'),
  ], async (d) => {
    if (!d.novo) return;
    await vincular(Number(d.novo), g.id);
    aviso('Dependente vinculado.');
  }, 'Vincular');
  return dialog;
}

function acesso(p) {
  formulario(`Acesso de ${p.nome_completo}`, [
    h('p', { class: 'suave' }, p.email ? 'Gerar uma nova senha provisória encerra as sessões atuais.' : 'Será criada uma senha provisória, trocada no primeiro acesso.'),
    campo('E-mail de login', { name: 'email', type: 'email', value: p.email || '' }),
    p.email && p.acesso_ativo ? h('p', {}, h('button', { type: 'button', class: 'btn mini perigo', onclick: async (e) => {
      try { await api(`/participantes/${p.id}/acesso`, { method: 'DELETE' }); e.target.closest('dialog').close(); aviso('Acesso bloqueado.'); await carregar(); }
      catch (err) { aviso(err.message); }
    } }, 'Bloquear acesso')) : null,
  ], async (d) => {
    const r = await api(`/participantes/${p.id}/acesso`, { method: 'POST', body: d });
    await carregar();
    formulario('Senha provisória', [h('p', {}, 'Anote e entregue à pessoa. Ela não será mostrada de novo.'),
      campo('Senha', { readonly: true, value: r.senha_provisoria })], async () => {}, 'Já anotei');
  }, p.email ? 'Gerar nova senha' : 'Criar acesso');
}

function desenhar() {
  const t = busca.value.toLowerCase();
  const f = filtro.value;
  const vis = pessoas.filter((p) => p.nome_completo.toLowerCase().includes(t)
    && (!f || (f === 'inativo' ? p.situacao === 'inativo' : p.perfil === f)));
  lista.replaceChildren(...(vis.length ? vis.map((p) => {
    const paga = p.perfil !== 'participante' && p.situacao === 'ativo';
    const deps = pessoas.filter((x) => x.pagante_id === p.id).length;
    return h('div', { class: 'card item' },
      p.foto ? h('img', { class: 'avatar', src: p.foto, alt: '' }) : h('span', { class: 'avatar' }, p.nome_completo[0].toUpperCase()),
      h('div', { class: 'info' }, h('strong', {}, p.nome_completo), selo(p.perfil), p.situacao === 'inativo' && selo('inativo'),
        p.responsavel_nome && h('small', {}, ` Responsável: ${p.responsavel_nome}`), deps ? h('small', {}, ` ${deps} dependente(s)`) : null),
      h('div', { class: 'acoes' },
        h('button', { class: 'btn mini sec', onclick: () => editar(p) }, 'Editar'),
        paga && h('button', { class: 'btn mini sec', onclick: () => dependentes(p) }, 'Dependentes'),
        p.situacao === 'ativo' && p.id !== user.participante_id && h('button', { class: 'btn mini sec', onclick: () => acesso(p) }, 'Acesso')));
  }) : [vazio('Ninguém encontrado.')]));
}

try {
  user = await iniciar({ somenteOrganizador: true });
  render('Família', h('button', { class: 'btn', onclick: () => editar() }, '+ Familiar'),
    abasFamilia(user, 'participantes'), h('div', { class: 'filtros' }, busca, filtro), lista);
  await carregar();
} catch (e) { falha(e); }
