import { api } from './api.js';
import { iniciar, render, falha } from './layout.js';
import { h, campo, escolha, pedirMotivo, aviso, vazio, selo, brl, dataBR, chave, paraCentavos, emReais, hoje, FORMAS } from './ui.js';
import { historico } from './historico.js';

const area = h('div');
const eventoDaTela = new URLSearchParams(location.search).get('evento');
const botaoNovo = h('button', { class: 'btn', onclick: () => novo().catch((e) => aviso(e.message)) }, '+ Pagamento');

async function listar() {
  const itens = (await api('/pagamentos')).filter((p) => !eventoDaTela || String(p.evento_id) === eventoDaTela);
  botaoNovo.hidden = false;
  area.replaceChildren(historico(itens, (p) => pedirMotivo('Estornar pagamento', async (motivo) => {
    await api(`/pagamentos/${p.id}/estornar`, { method: 'POST', body: { motivo } });
    aviso('Pagamento estornado.');
    await listar();
  })));
}

const voltar = (fn, texto = 'Voltar') => h('button', { type: 'button', class: 'btn sec', onclick: fn }, texto);

/* Etapa 1: buscar a pessoa */
async function novo() {
  const [pessoas, parcelas] = await Promise.all([api('/participantes'), api('/parcelas')]);
  botaoNovo.hidden = true;
  const resultados = h('div', { class: 'lista' });
  const busca = h('input', { type: 'search', placeholder: 'Digite o nome', oninput: () => {
    const t = busca.value.trim().toLowerCase();
    const achados = t ? pessoas.filter((p) => p.nome_completo.toLowerCase().includes(t)).slice(0, 20) : [];
    resultados.replaceChildren(...(achados.length ? achados.map((p) => h('button', { type: 'button', class: 'card opcao', onclick: () => escolher(p, parcelas) }, p.nome_completo))
      : t ? [vazio('Ninguém encontrado.')] : []));
  } });
  area.replaceChildren(h('h2', {}, '1. Buscar participante'), h('label', {}, 'Nome', busca), resultados,
    h('p', { class: 'botoes' }, voltar(() => listar(), 'Cancelar')));
  busca.focus();
}

/* Etapas 2 e 3: listar e selecionar as parcelas */
function escolher(pessoa, parcelas, marcadas = new Set(), evento = null) {
  const dela = parcelas.filter((p) => p.participante_id === pessoa.id && p.status !== 'cancelada');
  const eventos = [...new Map(dela.map((p) => [String(p.evento_id || 0), p.evento || 'Sem evento'])).entries()];
  const atual = evento ?? (eventos.some(([v]) => v === eventoDaTela) ? eventoDaTela : eventos[0]?.[0]);
  // Cada recebimento é de um único evento: trocar o evento limpa a seleção.
  const doAluno = dela.filter((p) => String(p.evento_id || 0) === atual);
  const seletor = eventos.length ? h('label', {}, 'Evento', h('select', { onchange: (e) => escolher(pessoa, parcelas, new Set(), e.target.value) },
    eventos.map(([v, t]) => h('option', { value: v, selected: v === atual }, t)))) : null;
  const total = h('strong', {});
  const seguir = h('button', { type: 'button', class: 'btn', onclick: () => confirmar(pessoa, parcelas, doAluno.filter((p) => marcadas.has(p.id))) }, 'Continuar');
  const atualizar = () => {
    total.textContent = brl(doAluno.filter((p) => marcadas.has(p.id)).reduce((s, p) => s + p.saldo_centavos, 0));
    seguir.disabled = !marcadas.size;
  };
  area.replaceChildren(h('h2', {}, `2. Parcelas de ${pessoa.nome_completo}`),
    seletor || '',
    h('div', { class: 'lista' }, doAluno.length ? doAluno.map((p) => h('label', { class: 'card item' },
      h('input', { type: 'checkbox', checked: marcadas.has(p.id), disabled: p.status === 'paga', onchange: (e) => {
        if (e.target.checked) marcadas.add(p.id); else marcadas.delete(p.id);
        atualizar();
      } }),
      h('span', { class: 'info' }, h('strong', {}, `${p.descricao} · ${p.numero}/${p.num_parcelas}`),
        h('small', {}, `Vence ${dataBR(p.vencimento)} · Original ${brl(p.valor_centavos)} · Pago ${brl(p.pago_centavos)}`), h('br'), selo(p.status)),
      h('span', { class: 'valor' }, h('small', {}, 'restante'), h('br'), brl(p.saldo_centavos)))) : vazio('Essa pessoa não tem cobranças.')),
    h('div', { class: 'card barra-total' }, h('span', {}, 'Total selecionado: ', total),
      h('span', { class: 'botoes' }, voltar(() => novo().catch((e) => aviso(e.message))), seguir)));
  atualizar();
}

/* Etapa 4: confirmar. O valor recebido quita primeiro o vencimento mais antigo. */
function confirmar(pessoa, parcelas, sel) {
  const total = sel.reduce((s, p) => s + p.saldo_centavos, 0);
  const token = chave();
  const recebido = h('input', { name: 'recebido', inputmode: 'decimal', value: emReais(total), oninput: () => repartir() });
  const previa = h('div', { class: 'card' });
  const erro = h('p', { class: 'erro', role: 'alert', hidden: true });
  let itens = [];
  function repartir() {
    let resto = paraCentavos(recebido.value) || 0;
    const excede = resto > total;
    itens = sel.map((p) => { const v = excede ? 0 : Math.min(resto, p.saldo_centavos); resto -= v; return { p, v }; });
    previa.replaceChildren(...(excede ? [h('p', { class: 'erro' }, 'O valor recebido é maior que o total selecionado.')]
      : itens.map(({ p, v }) => h('p', {}, `${p.descricao} ${p.numero}/${p.num_parcelas} (vence ${dataBR(p.vencimento)}): `, h('strong', {}, brl(v)),
        h('small', {}, v === 0 ? ' não recebe nada' : v < p.saldo_centavos ? ` parcial, faltarão ${brl(p.saldo_centavos - v)}` : ' quitada')))));
  }
  const botao = h('button', { class: 'btn', type: 'submit' }, 'Confirmar pagamento');
  const form = h('form', { novalidate: true }, erro,
    h('p', {}, 'Participante: ', h('strong', {}, pessoa.nome_completo)),
    h('p', {}, `Parcelas selecionadas: ${sel.length} · Total: `, h('strong', {}, brl(total))), h('br'),
    h('label', {}, 'Valor efetivamente recebido (R$)', recebido),
    h('p', { class: 'suave' }, 'Distribuição (do vencimento mais antigo para o mais novo):'), previa, h('br'),
    campo('Data', { name: 'data_pagamento', type: 'date', value: hoje(), max: hoje() }),
    escolha('Forma de pagamento', 'forma', Object.entries(FORMAS)),
    campo('Observação', { name: 'observacao', maxlength: 300 }),
    h('div', { class: 'botoes' }, voltar(() => escolher(pessoa, parcelas, new Set(sel.map((p) => p.id)), String(sel[0].evento_id || 0))), botao));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    erro.hidden = true;
    botao.disabled = true;
    try {
      const d = Object.fromEntries(new FormData(form));
      const v = paraCentavos(d.recebido);
      if (!v || v > total) throw new Error('Informe um valor recebido válido, até o total selecionado.');
      await api('/pagamentos/lote', { method: 'POST', body: { ...d, participante_id: pessoa.id, chave: token,
        itens: itens.filter((i) => i.v > 0).map((i) => ({ parcela_id: i.p.id, valor_centavos: i.v })) } });
      aviso('Pagamento registrado.');
      await listar();
    } catch (err) {
      erro.textContent = err.message;
      erro.hidden = false;
      botao.disabled = false;
      window.scrollTo(0, 0);
    }
  });
  repartir();
  area.replaceChildren(h('h2', {}, '3. Confirmar'), form);
}

try {
  await iniciar({ somenteOrganizador: true });
  render('Pagamentos', botaoNovo, area);
  await listar();
} catch (e) { falha(e); }
