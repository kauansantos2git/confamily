const crypto = require('crypto');
const bcrypt = require('bcrypt');
const env = require('../config/env');
const { query } = require('../config/db');
const { fail } = require('./util');

const sha256 = (v) => crypto.createHash('sha256').update(v).digest('hex');
let dummyHash; // evita revelar, pelo tempo de resposta, se o e-mail existe

function checkPassword(senha) {
  if (typeof senha !== 'string' || senha.length < 8 || Buffer.byteLength(senha) > 72) {
    fail('A senha deve ter de 8 a 72 caracteres.');
  }
  return senha;
}

async function login(email, senha) {
  if (typeof email !== 'string' || typeof senha !== 'string') fail('Informe e-mail e senha.');
  const [user] = await query(
    `SELECT u.id, u.senha_hash, u.ativo, p.situacao FROM usuarios u
     JOIN participantes p ON p.id = u.participante_id WHERE u.email = ?`, [email.trim().toLowerCase()]);
  dummyHash = dummyHash || await bcrypt.hash('senha-inexistente', 12);
  const ok = await bcrypt.compare(senha, user ? user.senha_hash : dummyHash);
  if (!user || !ok || !user.ativo || user.situacao !== 'ativo') {
    fail('E-mail ou senha incorretos.', 401);
  }
  const token = crypto.randomBytes(32).toString('hex');
  await query('DELETE FROM sessoes WHERE expira_em < ?', [Date.now()]);
  await query('INSERT INTO sessoes (token_hash, usuario_id, expira_em) VALUES (?, ?, ?)',
    [sha256(token), user.id, Date.now() + env.sessionHours * 3600000]);
  return token;
}

/** Perfil e situação são lidos a cada requisição, então revogações valem na hora. */
async function userFromToken(token) {
  if (!token) return null;
  const [user] = await query(
    `SELECT u.id, u.email, u.trocar_senha, p.id AS participante_id, p.nome_completo AS nome, p.perfil, p.foto
     FROM sessoes s JOIN usuarios u ON u.id = s.usuario_id JOIN participantes p ON p.id = u.participante_id
     WHERE s.token_hash = ? AND s.expira_em > ? AND u.ativo = 1 AND p.situacao = 'ativo'`,
    [sha256(token), Date.now()]);
  return user || null;
}

const logout = (token) => query('DELETE FROM sessoes WHERE token_hash = ?', [sha256(token || '')]);

async function changePassword(user, atual, nova) {
  const [row] = await query('SELECT senha_hash FROM usuarios WHERE id = ?', [user.id]);
  if (typeof atual !== 'string' || !(await bcrypt.compare(atual, row.senha_hash))) fail('Senha atual incorreta.');
  checkPassword(nova);
  if (nova === atual) fail('A nova senha deve ser diferente da atual.');
  await query('UPDATE usuarios SET senha_hash = ?, trocar_senha = 0 WHERE id = ?', [await bcrypt.hash(nova, 12), user.id]);
  await query('DELETE FROM sessoes WHERE usuario_id = ?', [user.id]);
}

module.exports = { login, logout, userFromToken, changePassword };
