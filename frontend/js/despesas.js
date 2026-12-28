import { api } from './api.js';
import { iniciar, render, falha } from './layout.js';
import { h, escolha, campo, formulario, pedirMotivo, aviso, vazio, brl, dataBR, paraCentavos, hoje, selo, emReais, verHistorico } from './ui.js';

import { opcoesEventos } from './eventos-comum.js';

const lista = h('div', { class: 'lista' });
const eventoDaTela = new URLSearchParams(location.search).get('evento');
let eventos = [];
let itens = [];
const carregar = async () => {
  [itens, eventos] = await Promise.all([api('/despesas'), api('/eventos')]);
  const visiveis = itens.filter((d) => !eventoDaTela || String(d.evento_id) === eventoDaTela);
  lista.replaceChildren(...(visiveis.length ? visiveis.map((d) => h('div', { class: 'card item' },
    h('div', { class: 'info' }, h('strong', {}, d.descricao), h('small', {}, `${d.evento || 'Geral'} · ${d.categoria} · ${dataBR(d.data_despesa)} · lançado por ${d.responsavel}`),
      d.observacoes && h('small', {}, h('br'), d.observacoes),
      d.cancelada_em && h('small', {}, h('br'), selo('estorno'), ` Cancelada: ${d.motivo_cancelamento}`)),
    h('div', { class: `valor ${d.cancelada_em ? 'riscado' : ''}` }, brl(d.valor_centavos)),
    h('div', { class: 'acoes' },
      h('button', { class: 'btn mini sec', onclick: async () => { try { verHistorico('Histórico da despesa', await api(`/historico/despesa/${d.id}`)); } catch (e) { aviso(e.message); } } }, 'Histórico'),
      !d.cancelada_em && h('button', { class: 'btn mini sec', onclick: () => editar(d) }, 'Editar'),
      !d.cancelada_em && h('button', { class: 'btn mini perigo', onclick: () => pedirMotivo('Cancelar despesa', async (motivo) => {
        await api(`/despesas/${d.id}/cancelar`, { method: 'POST', body: { motivo } }); await carregar();
      }) }, 'Cancelar despesa')))) : [vazio('Nenhuma despesa lançada.')]));
};

function editar(d = {}) {
  const categorias = [...new Set(['Alimentação', 'Hospedagem', 'Decoração', 'Transporte', 'Brindes', 'Outros', ...itens.map((d) => d.categoria)])];
  formulario(d.id ? 'Editar despesa' : 'Nova despesa', [
    escolha('Evento', 'evento_id', opcoesEventos(eventos, 'Geral (sem evento)'), d.id ? d.evento_id || '' : eventoDaTela || ''),
    campo('Descrição', { name: 'descricao', maxlength: 150, value: d.descricao || '' }),
    campo('Categoria', { name: 'categoria', list: 'categorias', maxlength: 60, value: d.categoria || '' }),
    h('datalist', { id: 'categorias' }, categorias.map((c) => h('option', { value: c }))),
    campo('Valor (R$)', { name: 'valor', inputmode: 'decimal', placeholder: '0,00', value: d.id ? emReais(d.valor_centavos) : '' }),
    campo('Data', { name: 'data_despesa', type: 'date', value: d.data_despesa || hoje() }),
    campo('Observações', { name: 'observacoes', maxlength: 500, value: d.observacoes || '' }),
    d.id && campo('Motivo da alteração', { name: 'motivo', maxlength: 300 }),
  ], async (dados) => {
    const centavos = paraCentavos(dados.valor);
    if (!centavos) throw new Error('Informe um valor válido.');
    // "d" é a despesa em edição; "dados" é o que veio do formulário.
    await api(d.id ? `/despesas/${d.id}` : '/despesas', { method: d.id ? 'PUT' : 'POST', body: { ...dados, valor_centavos: centavos } });
    aviso('Despesa salva.');
    await carregar();
  });
}

try {
  await iniciar({ somenteOrganizador: true });
  render('Despesas', h('button', { class: 'btn', onclick: () => editar() }, '+ Despesa'), lista);
  await carregar();
} catch (e) { falha(e); }
