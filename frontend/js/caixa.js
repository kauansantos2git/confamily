import { api } from './api.js';
import { iniciar, render, falha } from './layout.js';
import { h, brl, saldo, dataBR, vazio, aviso } from './ui.js';

const url = new URLSearchParams(location.search);
const evento = Number(url.get('evento')) || null;

function formulario(titulo, rota, campos, montar, aberto = false, complemento = null) {
  const chave = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  const valor = h('input', { type: 'number', min: '0.01', step: '0.01', inputmode: 'decimal' });
  const botao = h('button', { type: 'button', class: 'btn', onclick: async () => {
    const centavos = Math.round(Number(valor.value) * 100);
    if (!(centavos > 0)) return aviso('Informe o valor.');
    if (!window.confirm(`${titulo}: ${brl(centavos)}?`)) return null;
    botao.disabled = true;
    try {
      await api(rota, { method: 'POST', body: { ...montar(), valor_centavos: centavos, chave } });
      location.href = `/pages/caixa.html${evento ? `?evento=${evento}` : ''}`;
    } catch (e) { aviso(e.message); botao.disabled = false; }
    return null;
  } }, 'Confirmar');

  const conteudo = h('div', { class: 'caixa-accordion-conteudo' },
    complemento,
    h('label', {}, 'Valor (R$)', valor),
    campos,
    botao);
  const painel = h('div', { class: 'caixa-accordion-painel', inert: !aberto }, conteudo);
  const topo = h('button', { type: 'button', class: 'caixa-accordion-topo', 'aria-expanded': String(aberto) }, titulo);
  const card = h('article', { class: `card caixa-accordion${aberto ? ' aberta' : ''}` }, topo, painel);
  const fechar = () => {
    card.classList.remove('aberta');
    topo.setAttribute('aria-expanded', 'false');
    painel.inert = true;
  };
  topo.addEventListener('click', () => {
    const abrir = !card.classList.contains('aberta');
    card.parentElement.querySelectorAll('.caixa-accordion.aberta').forEach((c) => c.fechar?.());
    if (!abrir) return;
    card.classList.add('aberta');
    topo.setAttribute('aria-expanded', 'true');
    painel.inert = false;
  });
  card.fechar = fechar;
  if (aberto) painel.inert = false;
  return card;
}

const hoje = () => new Date().toLocaleDateString('en-CA');

try {
  await iniciar({ somenteOrganizador: true });
  const d = await api(`/caixa${evento ? `?evento=${evento}` : ''}`);
  const nome = evento ? d.eventos.find((e) => e.id === evento)?.nome : 'Caixa da Família';

  const descricao = h('input', { maxlength: 200 });
  const data = h('input', { type: 'date', value: hoje() });
  const obs = h('input', { maxlength: 500 });
  const entrada = formulario(evento ? 'Outras entradas' : 'Registrar entrada', '/caixa/entradas',
    [h('label', {}, 'Descrição', descricao), h('label', {}, 'Data do recebimento', data), h('label', {}, 'Informações adicionais', obs)],
    () => ({ destino: evento, descricao: descricao.value, data_movimento: data.value, observacoes: obs.value }), url.get('acao') === 'entrada');

  const destino = !evento && h('select', {}, d.eventos.map((e) => h('option', { value: e.id }, e.nome)));
  const transferir = (evento || d.eventos.length) && formulario(evento ? 'Transferir para o Caixa da Família' : 'Transferir para evento', '/caixa/transferencias',
    destino && h('label', {}, 'Evento de destino', destino), () => ({ origem: evento, destino: destino ? Number(destino.value) : null }));
  const receber = evento && formulario('Receber do Caixa da Família', '/caixa/transferencias', null, () => ({ origem: null, destino: evento }), false,
    h('div', { class: 'card-saldo caixa-saldo-familia' }, h('strong', {}, 'Saldo do Caixa da Família'), saldo(d.saldo_caixa_familia))); 
  const despesa = h('a', { class: 'btn sec', href: `/pages/despesas.html${evento ? `?evento=${evento}` : ''}` }, 'Registrar despesa');

  const classe = { 'Entrada externa': 'entrada', Despesa: 'despesa', 'Transferência recebida': 'recebida', 'Transferência enviada': 'enviada' };
  render(nome || 'Caixa', despesa,
    h('div', { class: 'card card-saldo' }, h('strong', {}, 'Saldo atual'), saldo(d.saldo)),
    entrada, transferir, receber,
    h('h2', {}, 'Histórico'),
    h('div', { class: 'lista' }, d.movimentos.length ? d.movimentos.map((m) => h('div', { class: `card item mov ${classe[m.tipo] || ''}` },
      h('div', { class: 'info' }, h('strong', {}, m.tipo), h('small', {}, [m.descricao, m.outro && `${Number(m.valor) < 0 ? 'Para' : 'De'}: ${m.outro}`,
        `${dataBR(m.data)}, registrado às ${new Date(m.criado_em).toLocaleTimeString('pt-BR', { timeStyle: 'short' })}`, m.responsavel && `por ${m.responsavel}`].filter(Boolean).join(' · '))),
      h('div', { class: 'valor' }, brl(Number(m.valor))))) : vazio('Nenhuma movimentação.')));
} catch (e) { falha(e); }
