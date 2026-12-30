import { api } from './api.js';
import { iniciar, render, falha } from './layout.js';
import { h, campo, formulario, pedirMotivo, aviso, vazio, selo, brl, dataBR, chave, paraCentavos, emReais, hoje, verHistorico, escolha } from './ui.js';

import { opcoesEventos } from './eventos-comum.js';
import { cartaoEscolha } from './escolha-pagamento.js';

let parcelas = [];
let pendentes = [];
let eventos = [];
const filtroEvento = h('select', { 'aria-label': 'Evento', onchange: () => desenhar() });
const busca = h('input', { type: 'search', placeholder: 'Buscar pessoa ou cobrança', 'aria-label': 'Buscar', oninput: () => desenhar() });
const filtro = h('select', { 'aria-label': 'Situação', onchange: () => desenhar() },
  [['', 'Todas'], ['aberta', 'Abertas'], ['atrasada', 'Atrasadas'], ['paga', 'Pagas'], ['cancelada', 'Canceladas']].map(([v, t]) => h('option', { value: v }, t)));
const lista = h('div', { class: 'lista' });
const carregar = async () => {
  [parcelas, eventos, pendentes] = await Promise.all([api('/parcelas'), api('/eventos'), api('/cobrancas/pendentes')]);
  const atual = filtroEvento.value || new URLSearchParams(location.search).get('evento') || '';
  filtroEvento.replaceChildren(...[['', 'Todos os eventos'], ['0', 'Sem evento'], ...opcoesEventos(eventos, '').slice(1)]
    .map(([v, t]) => h('option', { value: v, selected: String(v) === atual }, t)));
  desenhar();
};

async function nova() {
  const pessoas = (await api('/participantes')).filter((p) => p.situacao === 'ativo');
  const token = chave(); // a mesma chave em um reenvio evita cobrança duplicada
  const padrao = h('input', { name: 'valor', inputmode: 'decimal', placeholder: '0,00' });
  const linhas = pessoas.map((p) => {
    const check = h('input', { type: 'checkbox' });
    const valor = h('input', { type: 'text', inputmode: 'decimal', placeholder: 'padrão', 'aria-label': `Valor de ${p.nome_completo}` });
    return { p, check, valor, el: h('div', { class: 'linha-check' }, check, h('span', {}, p.nome_completo), valor) };
  });
  const parcelavel = h('input', { type: 'checkbox' });
  const todos = h('input', { type: 'checkbox', onchange: (e) => linhas.forEach((l) => { l.check.checked = e.target.checked; }) });
  if (!eventos.some((e) => e.financeiro_em)) { aviso('Primeiro crie um evento com contribuição e habilite o financeiro dele.'); return; }
  formulario('Nova cobrança', [
    escolha('Evento', 'evento_id', opcoesEventos(eventos, 'Escolha o evento', true), filtroEvento.value),
    campo('Descrição (opcional)', { name: 'descricao', maxlength: 150, required: false }),
    h('label', {}, 'Valor total (R$)', padrao),
    h('label', { class: 'linha-check' }, parcelavel, h('span', {}, 'Permitir parcelamento')),
    campo('Primeiro vencimento', { name: 'vencimento', type: 'date', value: hoje() }),
    h('p', { class: 'suave' }, 'Marque quem será cobrado. Preencha o campo ao lado só se o valor for diferente; quem é isento fica desmarcado.'),
    h('label', { class: 'linha-check' }, todos, h('span', {}, 'Selecionar todos')),
    h('div', { class: 'rolagem' }, linhas.map((l) => l.el)),
  ], async (d) => {
    const itens = linhas.filter((l) => l.check.checked).map((l) => {
      const v = paraCentavos(l.valor.value.trim() || d.valor);
      if (!v) throw new Error(`Valor inválido para ${l.p.nome_completo}.`);
      return { participante_id: l.p.id, valor_centavos: v };
    });
    if (!itens.length) throw new Error('Selecione ao menos uma pessoa.');
    await api('/cobrancas', { method: 'POST', body: { evento_id: d.evento_id, descricao: d.descricao, permite_parcelamento: parcelavel.checked, vencimento: d.vencimento, chave: token, itens } });
    aviso('Cobrança criada.');
    await carregar();
  }, 'Criar cobrança');
}

function vincular(cobrancaId) {
  formulario('Vincular cobrança a um evento', [escolha('Evento', 'evento_id', opcoesEventos(eventos, 'Escolha o evento', true))], async (d) => {
    await api(`/cobrancas/${cobrancaId}/evento`, { method: 'PUT', body: d });
    await carregar();
  });
}

async function ver(p) {
  const [a, b] = await Promise.all([api(`/historico/parcela/${p.id}`), api(`/historico/cobranca/${p.cobranca_id}`)]);
  verHistorico('Histórico (parcela e cobrança)', [...a, ...b].sort((x, y) => String(y.criado_em).localeCompare(String(x.criado_em))));
}

function editarParcela(p) {
  formulario(`${p.participante} · parcela ${p.numero}/${p.num_parcelas}`, [
    campo('Valor (R$)', { name: 'valor', inputmode: 'decimal', value: emReais(p.valor_centavos) }),
    campo('Vencimento', { name: 'vencimento', type: 'date', value: p.vencimento }),
    campo('Motivo da alteração', { name: 'motivo', maxlength: 300 }),
  ], async (d) => {
    const v = paraCentavos(d.valor);
    if (!v) throw new Error('Informe um valor válido.');
    await api(`/parcelas/${p.id}`, { method: 'PUT', body: { ...d, valor_centavos: v } });
    aviso('Parcela atualizada.');
    await carregar();
  });
}

async function editarCobranca(cobrancaId) {
  const aguardando = pendentes.filter((p) => p.cobranca_id === cobrancaId);
  const todas = [...parcelas.filter((p) => p.cobranca_id === cobrancaId), ...aguardando.map((p) => ({ ...p, status: 'aguardando' }))];
  const pessoas = (await api('/participantes')).filter((p) => p.situacao === 'ativo');
  const jaEsteve = new Set(todas.map((p) => p.participante_id));
  const atuais = [...new Map(todas.filter((p) => p.status !== 'cancelada').map((p) => [p.participante_id, p.participante])).entries()];
  const saem = atuais.map(([pid, nome]) => ({ pid, check: h('input', { type: 'checkbox' }), nome }));
  const entram = pessoas.filter((p) => !jaEsteve.has(p.id)).map((p) => ({
    pid: p.id, nome: p.nome_completo, check: h('input', { type: 'checkbox' }),
    valor: h('input', { type: 'text', inputmode: 'decimal', placeholder: '0,00', 'aria-label': `Valor de ${p.nome_completo}` }),
  }));
  const linhas = (lista) => h('div', { class: 'rolagem' }, lista.map((l) => h('div', { class: 'linha-check' }, l.check, h('span', {}, l.nome), l.valor || null)));
  formulario('Editar cobrança', [
    campo('Descrição', { name: 'descricao', maxlength: 150, value: todas[0].descricao, required: false }),
    saem.length ? [h('p', { class: 'suave' }, 'Marque para REMOVER (só quem não tem pagamento):'), linhas(saem)] : null,
    entram.length ? [h('p', { class: 'suave' }, 'Marque para ADICIONAR e informe o valor total da pessoa:'), linhas(entram),
      aguardando.length ? null : campo('Primeiro vencimento dos adicionados', { name: 'vencimento', type: 'date', value: hoje() })] : null,
    campo('Motivo da alteração', { name: 'motivo', maxlength: 300 }),
  ].flat(), async (d) => {
    const adicionar = entram.filter((l) => l.check.checked).map((l) => {
      const v = paraCentavos(l.valor.value);
      if (!v) throw new Error(`Valor inválido para ${l.nome}.`);
      return { participante_id: l.pid, valor_centavos: v };
    });
    await api(`/cobrancas/${cobrancaId}`, { method: 'PUT', body: { ...d, adicionar, remover: saem.filter((l) => l.check.checked).map((l) => l.pid) } });
    aviso('Cobrança atualizada.');
    await carregar();
  });
}

function desenhar() {
  const t = busca.value.toLowerCase();
  const vis = parcelas.filter((p) => (!filtro.value || p.status === filtro.value)
    && (!filtroEvento.value || String(p.evento_id || 0) === filtroEvento.value)
    && `${p.participante} ${p.pagante} ${p.descricao}`.toLowerCase().includes(t));
  const espera = pendentes.filter((p) => (!filtro.value || filtro.value === 'aberta')
    && (!filtroEvento.value || String(p.evento_id) === filtroEvento.value)
    && `${p.participante} ${p.pagante} ${p.descricao}`.toLowerCase().includes(t))
    .map((p) => h('div', { class: 'card item' },
      h('div', { class: 'info' }, h('strong', {}, p.participante),
        h('small', {}, [p.evento, p.descricao, `Responsável: ${p.pagante}`].filter(Boolean).join(' · ')), h('br'),
        selo('aguardando escolha')),
      h('div', { class: 'valor' }, brl(p.valor_centavos)),
      h('div', { class: 'acoes' },
        p.pode_escolher && h('button', { class: 'btn mini', onclick: () => {
          const d = formulario('Forma de pagamento', [cartaoEscolha(p, async () => { d.close(); d.remove(); await carregar(); })], async () => {});
          d.querySelector('[type=submit]').hidden = true;
        } }, 'Definir pagamento'),
        h('button', { class: 'btn mini sec', onclick: () => editarCobranca(p.cobranca_id).catch((e) => aviso(e.message)) }, 'Editar cobrança'))));
  lista.replaceChildren(...espera, ...(vis.length ? vis.map((p) => h('div', { class: 'card item' },
    h('div', { class: 'info' }, h('strong', {}, p.participante),
      h('small', {}, `${p.evento || 'SEM EVENTO'} · ${p.descricao} · ${p.numero}/${p.num_parcelas} · vence ${dataBR(p.vencimento)}`), h('br'),
      h('small', {}, `Responsável: ${p.pagante}${p.motivo_cancelamento ? ` · Motivo: ${p.motivo_cancelamento}` : ''}`), h('br'), selo(p.status)),
    h('div', { class: 'valor' }, brl(p.valor_centavos), p.pago_centavos > 0 && h('small', {}, h('br'), `pago ${emReais(p.pago_centavos)}`)),
    h('div', { class: 'acoes' },
      !p.evento_id && h('button', { class: 'btn mini', onclick: () => vincular(p.cobranca_id) }, 'Vincular a evento'),
      h('button', { class: 'btn mini sec', onclick: () => ver(p).catch((e) => aviso(e.message)) }, 'Histórico'),
      p.status !== 'cancelada' && h('button', { class: 'btn mini sec', onclick: () => editarParcela(p) }, 'Editar parcela'),
      h('button', { class: 'btn mini sec', onclick: () => editarCobranca(p.cobranca_id).catch((e) => aviso(e.message)) }, 'Editar cobrança'),
      p.status !== 'cancelada' && p.pago_centavos === 0 && h('button', { class: 'btn mini perigo', onclick: () => pedirMotivo('Cancelar parcela', async (motivo) => {
        await api(`/parcelas/${p.id}/cancelar`, { method: 'POST', body: { motivo } }); await carregar();
      }) }, 'Cancelar parcela')))) : espera.length ? [] : [vazio('Nenhuma cobrança por aqui.')]));
}

try {
  await iniciar({ somenteOrganizador: true });
  render('Cobranças', h('button', { class: 'btn', onclick: () => nova().catch((e) => aviso(e.message)) }, '+ Cobrança'),
    h('div', { class: 'filtros' }, filtroEvento, busca, filtro), lista);
  await carregar();
} catch (e) { falha(e); }
