import { api } from './api.js';
import { h, campo, escolha, formulario, aviso } from './ui.js';
import { TIPOS } from './eventos-comum.js';

const area = (label, name, value) => h('label', {}, label, h('textarea', { name, rows: 4, maxlength: 5000 }, value || ''));

export function formEvento(evento, aoSalvar) {
  const e = evento || {};
  const unica = h('input', { type: 'checkbox', name: 'data_unica', checked: !!e.id && e.data_inicio === e.data_fim });
  const fim = campo('Data final', { name: 'data_fim', type: 'date', value: e.data_fim || '' });
  const tipo = escolha('Tipo de evento', 'tipo', Object.entries(TIPOS), e.tipo || 'livre');
  const encaminhar = h('input', { type: 'hidden', name: 'encaminhar', value: '' });
  const botaoFin = h('button', { type: 'button', class: 'btn sec', onclick: (ev) => { encaminhar.value = '1'; ev.target.form.requestSubmit(); } },
    'Encaminhar para o financeiro do evento');
  const blocoFin = h('p', {}, e.financeiro_em ? h('span', { class: 'suave' }, 'Financeiro do evento já habilitado.') : botaoFin);
  const atualizar = () => {
    fim.hidden = unica.checked;
    blocoFin.hidden = tipo.querySelector('select').value !== 'contribuicao';
  };
  unica.addEventListener('change', atualizar);
  tipo.addEventListener('change', atualizar);
  atualizar();
  formulario(e.id ? 'Editar evento' : 'Criar evento', [
    campo('Nome do evento', { name: 'nome', maxlength: 150, value: e.nome || '' }),
    h('label', { class: 'linha-check' }, unica, h('span', {}, 'Evento com data única')),
    campo('Data inicial', { name: 'data_inicio', type: 'date', value: e.data_inicio || '' }), fim,
    campo('Horário de check-in', { name: 'checkin', type: 'time', value: e.checkin || '' }),
    campo('Horário de check-out', { name: 'checkout', type: 'time', value: e.checkout || '' }),
    tipo, blocoFin, encaminhar,
    area('Descrição', 'descricao', e.descricao), area('Regras', 'regras', e.regras),
    h('p', { class: 'suave' }, 'As imagens e o cronograma são adicionados na página do evento.'),
  ], async (dados) => {
    const querFinanceiro = dados.encaminhar && dados.tipo === 'contribuicao';
    encaminhar.value = '';
    const r = await api(e.id ? `/eventos/${e.id}` : '/eventos', { method: e.id ? 'PUT' : 'POST', body: dados });
    const id = e.id || r.id;
    e.id = id; // se o passo seguinte falhar, salvar de novo não duplica o evento
    if (querFinanceiro) await api(`/eventos/${id}/financeiro`, { method: 'POST' });
    aviso('Evento salvo.');
    if (querFinanceiro) location.href = `/pages/dashboard.html?evento=${id}`;
    else await aoSalvar(id);
  });
}
