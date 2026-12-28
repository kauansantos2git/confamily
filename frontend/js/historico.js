import { h, brl, dataBR, FORMAS, selo, vazio } from './ui.js';

export function historico(itens, estornar) {
  if (!itens.length) return vazio('Nenhum pagamento registrado.');
  return h('div', { class: 'lista' }, itens.map((p) => h('div', { class: 'card item' },
    h('div', { class: 'info' }, h('strong', {}, p.participante),
      h('small', {}, `${p.descricao} (parcela ${p.numero}) · ${dataBR(p.data_pagamento)} · ${FORMAS[p.forma]}`), h('br'),
      h('small', {}, `Pagante: ${p.pagante} · Registrado por ${p.registrado_por}`),
      p.observacao && h('small', {}, h('br'), `${p.tipo === 'estorno' ? 'Motivo' : 'Obs.'}: ${p.observacao}`), h('br'),
      p.tipo === 'estorno' ? selo('estorno') : p.estornado_por_id ? selo('estornado') : null),
    h('div', { class: `valor ${p.estornado_por_id ? 'riscado' : ''}` }, `${p.tipo === 'estorno' ? '− ' : ''}${brl(p.valor_centavos)}`),
    estornar && p.tipo === 'pagamento' && !p.estornado_por_id && h('div', { class: 'acoes' },
      h('button', { class: 'btn mini perigo', onclick: () => estornar(p) }, 'Estornar')))));
}
