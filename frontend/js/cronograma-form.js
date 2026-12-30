import { api } from './api.js';
import { h, campo, formulario } from './ui.js';
import { editorImagens } from './midia.js';

/** Criar ou editar uma atividade do cronograma (somente organizadores; o backend confere). */
export function formItem(evento, item, aoSalvar) {
  const it = item || {};
  const ed = editorImagens(it.imagens || []);
  formulario(it.id ? 'Editar atividade' : 'Nova atividade', [
    campo('Título', { name: 'titulo', maxlength: 150, value: it.titulo || '' }),
    campo('Dia', { name: 'dia', type: 'date', value: it.dia || (evento.data_inicio === evento.data_fim ? evento.data_inicio : '') }),
    campo('Horário ou período (opcional)', { name: 'horario', maxlength: 30, value: it.horario || '', placeholder: '08h00 às 09h00' }),
    h('label', {}, 'Texto descritivo', h('textarea', { name: 'texto', rows: 4, maxlength: 5000 }, it.texto || '')),
    ed.el,
  ], async (dados) => {
    await api(it.id ? `/itens/${it.id}` : `/eventos/${evento.id}/itens`, { method: it.id ? 'PUT' : 'POST', body: { ...dados, imagens: ed.ids() } });
    await aoSalvar();
  });
}
