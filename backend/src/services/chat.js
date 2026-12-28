const { query, transaction } = require('../config/db');
const midias = require('./midias');
const { fail, id, audit } = require('./util');

const JANELA_EDICAO = 5 * 60 * 1000;
const clientes = new Set(); // conexões abertas (um único servidor)

function transmitir(evento) {
  const linha = `data: ${JSON.stringify(evento)}\n\n`;
  for (const res of clientes) res.write(linha);
}
function conectar(res) {
  clientes.add(res);
  return () => clientes.delete(res);
}

const SELECT = `SELECT m.id, m.usuario_id, m.tipo, m.texto, m.midia_id, m.duracao, m.criado_em, m.editado_em,
  p.nome_completo AS autor, p.perfil AS autor_perfil, p.id AS autor_id
  FROM mensagens m JOIN usuarios u ON u.id = m.usuario_id JOIN participantes p ON p.id = u.participante_id`;
const formatar = (m) => ({ ...m, criado_em: Number(m.criado_em), editado_em: m.editado_em === null ? null : Number(m.editado_em) });

async function fotos(ids) {
  if (!ids.length) return {};
  const rows = await query(`SELECT id, foto FROM participantes WHERE id IN (${ids.map(() => '?').join(',')})`, ids);
  return Object.fromEntries(rows.map((r) => [r.id, r.foto]));
}

/** Últimas 50 mensagens (ou as 50 anteriores a `antes`), em ordem cronológica. */
async function listar(user, antes) {
  const where = antes ? 'AND m.id < ?' : '';
  const rows = (await query(`${SELECT} WHERE m.apagado_em IS NULL ${where} ORDER BY m.id DESC LIMIT 50`, antes ? [id(antes)] : [])).reverse();
  return { eu: user.id, agora: Date.now(), mensagens: rows.map(formatar), fotos: await fotos([...new Set(rows.map((r) => r.autor_id))]) };
}

async function uma(messageId) {
  const [m] = await query(`${SELECT} WHERE m.id = ?`, [messageId]);
  return { mensagem: formatar(m), fotos: await fotos([m.autor_id]) };
}

async function enviar(user, body) {
  const texto = typeof body.texto === 'string' ? body.texto.trim() : '';
  if (texto.length > 2000) fail('Mensagem grande demais.');
  let tipo = 'texto';
  let midia = null;
  if (body.midia_id) {
    midia = id(body.midia_id, 'Arquivo');
    const [m] = await query('SELECT mime, enviado_por FROM midias WHERE id = ?', [midia]);
    const usado = await query('SELECT id FROM mensagens WHERE midia_id = ?', [midia]);
    if (!m || m.enviado_por !== user.id || usado.length) fail('Arquivo inválido.');
    tipo = { image: 'imagem', audio: 'audio', video: 'video' }[m.mime.split('/')[0]];
  } else if (!texto) fail('Escreva uma mensagem.');
  const duracao = tipo === 'audio' && Number.isInteger(body.duracao) && body.duracao >= 0 && body.duracao <= 3600 ? body.duracao : null;
  const r = await query('INSERT INTO mensagens (usuario_id, tipo, texto, midia_id, duracao, criado_em) VALUES (?, ?, ?, ?, ?, ?)',
    [user.id, tipo, texto || null, midia, duracao, Date.now()]);
  const dados = await uma(r.insertId);
  transmitir({ acao: 'nova', ...dados });
  return dados;
}

async function editar(user, messageId, body) {
  const texto = typeof body.texto === 'string' ? body.texto.trim() : '';
  if (!texto || texto.length > 2000) fail('Informe um texto de até 2000 caracteres.');
  await transaction(async (q) => {
    const [m] = await q('SELECT usuario_id, tipo, criado_em, apagado_em FROM mensagens WHERE id = ? FOR UPDATE', [messageId]);
    if (!m || m.apagado_em) fail('Mensagem não encontrada.', 404);
    if (m.usuario_id !== user.id) fail('Só o autor pode editar.', 403);
    if (m.tipo !== 'texto') fail('Só mensagens de texto podem ser editadas.', 409);
    if (Date.now() - Number(m.criado_em) > JANELA_EDICAO) fail('O prazo de 5 minutos para editar já passou.', 403);
    await q('UPDATE mensagens SET texto = ?, editado_em = ? WHERE id = ?', [texto, Date.now(), messageId]);
  });
  const dados = await uma(messageId);
  transmitir({ acao: 'editada', ...dados });
  return dados;
}

/** Exclusão lógica: o conteúdo some, ficam autor, data e quem apagou. */
async function apagar(user, messageId) {
  const midia = await transaction(async (q) => {
    const [m] = await q(`SELECT m.usuario_id, m.midia_id, m.apagado_em, p.perfil FROM mensagens m
                         JOIN usuarios u ON u.id = m.usuario_id JOIN participantes p ON p.id = u.participante_id
                         WHERE m.id = ? FOR UPDATE`, [messageId]);
    if (!m || m.apagado_em) fail('Mensagem não encontrada.', 404);
    const propria = m.usuario_id === user.id;
    if (!propria && !(user.perfil === 'organizador' && m.perfil !== 'organizador')) fail('Você não pode apagar esta mensagem.', 403);
    await q('UPDATE mensagens SET apagado_em = ?, apagado_por = ?, texto = NULL, midia_id = NULL WHERE id = ?', [Date.now(), user.id, messageId]);
    await audit(q, user, 'apagar', 'mensagem', messageId, { autor_usuario_id: m.usuario_id });
    return m.midia_id;
  });
  if (midia) await midias.limpar([midia]);
  transmitir({ acao: 'apagada', id: messageId });
  return { ok: true };
}

module.exports = { listar, enviar, editar, apagar, conectar };
