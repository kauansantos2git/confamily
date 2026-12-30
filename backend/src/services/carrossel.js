const { query, transaction } = require('../config/db');
const { fail, id, audit } = require('./util');
const midias = require('./midias');
const eventos = require('./eventos');

/** Itens do carrossel inicial (a logo é fixa no frontend). Evento finalizado sai de vez. */
async function listar() {
  // Não carrega a lista completa de eventos só para resolver os itens do carrossel.
  // A verificação de encerramento é restrita aos eventos efetivamente vinculados.
  await eventos.encerrarVencidos();
  await query("DELETE c FROM carrossel_inicio c JOIN eventos e ON e.id = c.evento_id WHERE e.status = 'finalizado'");
  return query(`SELECT
      CASE WHEN c.evento_id IS NULL THEN c.midia_id ELSE
        (SELECT ei.midia_id FROM evento_imagens ei
         WHERE ei.evento_id = c.evento_id ORDER BY ei.ordem LIMIT 1) END AS midia_id,
      c.evento_id, e.nome
    FROM carrossel_inicio c
    LEFT JOIN eventos e ON e.id = c.evento_id
    ORDER BY c.ordem`);
}

async function salvar(user, itens) {
  if (!Array.isArray(itens) || itens.length > 20) fail('Envie no máximo 20 imagens.');
  const sobras = await transaction(async (q) => {
    const antes = (await q('SELECT midia_id FROM carrossel_inicio FOR UPDATE')).map((r) => r.midia_id).filter(Boolean);
    await q('DELETE FROM carrossel_inicio');
    for (let n = 0; n < itens.length; n += 1) {
      const i = itens[n] || {};
      let midia = null; let evento = null;
      if (i.evento_id) {
        evento = id(i.evento_id, 'Evento');
        const [e] = await q("SELECT id FROM eventos WHERE id = ? AND status = 'aberto'", [evento]);
        if (!e) fail('Evento indisponível para o carrossel.');
      } else {
        midia = id(i.midia_id, 'Imagem');
        const [m] = await q("SELECT enviado_por FROM midias WHERE id = ? AND mime LIKE 'image/%'", [midia]);
        if (!m || (m.enviado_por !== user.id && !antes.includes(midia))) fail('Imagem inválida.');
      }
      await q('INSERT INTO carrossel_inicio (ordem, midia_id, evento_id) VALUES (?, ?, ?)', [n, midia, evento]);
    }
    await audit(q, user, 'editar', 'carrossel', 0);
    return antes;
  });
  await midias.limpar(sobras);
  return { ok: true };
}

module.exports = { listar, salvar };
