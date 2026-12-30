import { api } from './api.js';
import { h, aviso, brl, dataBR } from './ui.js';

/** Cartão onde o pagante escolhe à vista ou parcelado e gera a cobrança. */
export function cartaoEscolha(c, aoGerar) {
  const [avista, ...parceladas] = c.opcoes;
  const nome = `modo-${c.cobranca_id}-${c.participante_id}`;
  const radio = (valor, texto) => h('label', { class: 'linha-check' },
    h('input', { type: 'radio', name: nome, value: valor, checked: valor === 'avista', onchange: () => atualizar() }), h('span', {}, texto));
  const modos = [radio('avista', `À vista · ${brl(avista.total_centavos)}`), parceladas.length > 0 && radio('parcelado', 'Parcelado')];
  const seletor = h('select', { onchange: () => atualizar() },
    parceladas.map((o) => h('option', { value: o.n }, `${o.n}x de ${brl(o.valor_centavos)}`)));
  const campoParcelas = h('label', {}, 'Parcelas', seletor);
  const resumo = h('div', { class: 'previa-parcelas' });
  let opcao = avista;
  const parcelado = () => modos[1] && modos[1].querySelector('input').checked;
  function atualizar() {
    campoParcelas.hidden = !parcelado();
    opcao = parcelado() ? parceladas.find((o) => o.n === Number(seletor.value)) : avista;
    resumo.replaceChildren(...[
      h('p', {}, h('strong', {}, `${opcao.n}x de ${brl(opcao.valor_centavos)} · Total ${brl(opcao.total_centavos)}`)),
      opcao.diferenca_centavos > 0 && h('p', { class: 'erro' }, `O arredondamento das parcelas acrescenta ${brl(opcao.diferenca_centavos)} ao valor da cobrança.`),
      h('small', {}, `${opcao.n > 1 ? 'Vencimentos' : 'Vencimento'}: ${opcao.vencimentos.map(dataBR).join(', ')}`),
    ].filter(Boolean));
  }
  const botao = h('button', { type: 'button', class: 'btn', onclick: async () => {
    botao.disabled = true;
    try {
      await api('/cobrancas/escolher', { method: 'POST', body: { cobranca_id: c.cobranca_id, participante_id: c.participante_id,
        modalidade: parcelado() ? 'parcelado' : 'avista', parcelas: opcao.n, total_centavos: opcao.total_centavos } });
      aviso('Cobrança gerada.');
      await aoGerar();
    } catch (e) { aviso(e.message); botao.disabled = false; }
  } }, 'Gerar cobrança');
  atualizar();
  return h('div', { class: 'card' },
    h('strong', {}, c.evento), c.descricao && h('p', {}, c.descricao),
    h('p', {}, h('small', {}, c.participante)), h('p', {}, 'Valor total: ', h('strong', {}, brl(c.valor_centavos))),
    modos, campoParcelas, resumo, botao);
}
