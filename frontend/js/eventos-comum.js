import { h, dataBR } from './ui.js';
import { urlMidia } from './midia.js';

export const TIPOS = { livre: 'Livre', contribuicao: 'Exige contribuição', colaborativo: 'Colaborativo' };
export const periodo = (e) => (!e.data_inicio ? '' : e.data_inicio === e.data_fim ? dataBR(e.data_inicio) : `${dataBR(e.data_inicio)} a ${dataBR(e.data_fim)}`);
export const capa = (e) => (e.capa_id ? h('img', { class: 'capa', src: urlMidia(e.capa_id), alt: '', loading: 'lazy' }) : h('div', { class: 'capa sem' }, e.nome));
export const cardEvento = (e, href, ...extra) => h('a', { class: 'card card-evento', href }, capa(e),
  h('div', {}, h('strong', {}, e.nome), periodo(e) && h('small', {}, periodo(e)), ...extra));
/** Opções para <select> de evento. `comFinanceiro` limita aos que aceitam cobrança. */
export const opcoesEventos = (eventos, vazio, comFinanceiro = false) => [['', vazio],
  ...eventos.filter((e) => !comFinanceiro || e.financeiro_em).map((e) => [e.id, `${e.nome} (${periodo(e)})`])];
