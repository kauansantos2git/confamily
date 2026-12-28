const crypto = require('crypto');
const bcrypt = require('bcrypt');
const { query, transaction } = require('../config/db');
const { fail, text, id, date, oneOf, audit, today } = require('./util');

const PERFIS = ['participante', 'pagante', 'organizador'];

function parse(body) {
  const foto = body.foto || null;
  if (foto && (typeof foto !== 'string' || !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(foto) || foto.length > 200000)) {
    fail('Foto inválida ou grande demais.');
  }
  const nascimento = body.data_nascimento ? date(body.data_nascimento, 'Data de nascimento') : null;
  if (nascimento && nascimento > today()) fail('Data de nascimento no futuro.');
  return [
    text(body.nome_completo, 'nome completo'),
    nascimento,
    text(body.telefone, 'Telefone', { max: 30, required: false }),
    text(body.observacoes, 'Observações', { max: 500, required: false }),
    foto,
    oneOf(body.perfil, PERFIS, 'Perfil'),
    oneOf(body.situacao || 'ativo', ['ativo', 'inativo'], 'Situação'),
  ];
}

const list = () => query(
  `SELECT p.id, p.nome_completo, p.data_nascimento, p.telefone, p.observacoes, p.foto, p.perfil, p.situacao,
          r.pagante_id, g.nome_completo AS responsavel_nome, u.email, u.ativo AS acesso_ativo
   FROM participantes p
   LEFT JOIN responsaveis r ON r.dependente_id = p.id AND r.fim_em IS NULL
   LEFT JOIN participantes g ON g.id = r.pagante_id
   LEFT JOIN usuarios u ON u.participante_id = p.id
   ORDER BY p.nome_completo`);

async function create(user, body) {
  const values = parse(body);
  return transaction(async (q) => {
    const r = await q(`INSERT INTO participantes (nome_completo, data_nascimento, telefone, observacoes, foto, perfil, situacao)
                       VALUES (?, ?, ?, ?, ?, ?, ?)`, values);
    await audit(q, user, 'criar', 'participante', r.insertId, { nome: values[0], perfil: values[5] });
    return { id: r.insertId };
  });
}

async function update(user, pid, body) {
  const values = parse(body);
  const [perfil, situacao] = [values[5], values[6]];
  return transaction(async (q) => {
    const [old] = await q('SELECT perfil, situacao, nome_completo FROM participantes WHERE id = ? FOR UPDATE', [pid]);
    if (!old) fail('Participante não encontrado.', 404);
    if (pid === user.participante_id && (perfil !== old.perfil || situacao !== 'ativo')) {
      fail('Você não pode alterar o seu próprio perfil ou situação.');
    }
    if (perfil === 'participante' || situacao === 'inativo') {
      const deps = await q('SELECT id FROM responsaveis WHERE pagante_id = ? AND fim_em IS NULL', [pid]);
      if (deps.length) fail('Desvincule os dependentes antes de mudar o perfil ou inativar.');
    }
    await q(`UPDATE participantes SET nome_completo = ?, data_nascimento = ?, telefone = ?, observacoes = ?,
             foto = ?, perfil = ?, situacao = ? WHERE id = ?`, [...values, pid]);
    if (situacao === 'inativo') {
      await q('DELETE FROM sessoes WHERE usuario_id IN (SELECT id FROM usuarios WHERE participante_id = ?)', [pid]);
    }
    await audit(q, user, 'alterar', 'participante', pid,
      { antes: old, depois: { nome_completo: values[0], perfil, situacao } });
    return { id: pid };
  });
}

/** Passa as parcelas ainda em aberto para o novo responsável. Pagamentos antigos não mudam. */
async function moveOpen(q, dependenteId, paganteId) {
  const rows = await q(
    `SELECT pa.id, pa.valor_centavos,
       COALESCE((SELECT SUM(CASE WHEN tipo = 'estorno' THEN -CAST(valor_centavos AS SIGNED) ELSE CAST(valor_centavos AS SIGNED) END)
                 FROM pagamentos WHERE parcela_id = pa.id), 0) AS pago
     FROM parcelas pa WHERE pa.participante_id = ? AND pa.cancelada_em IS NULL FOR UPDATE`, [dependenteId]);
  for (const row of rows) {
    if (Number(row.pago) < row.valor_centavos) await q('UPDATE parcelas SET pagante_id = ? WHERE id = ?', [paganteId, row.id]);
  }
}

/** Define (ou remove, com paganteId = null) o responsável financeiro. */
async function setResponsavel(user, dependenteId, paganteId) {
  return transaction(async (q) => {
    // Trava os dois cadastros sempre na mesma ordem, para evitar vínculos cruzados simultâneos.
    for (const pid of [dependenteId, paganteId].filter(Boolean).sort((a, b) => a - b)) {
      const [row] = await q('SELECT id FROM participantes WHERE id = ? FOR UPDATE', [pid]);
      if (!row) fail('Participante não encontrado.', 404);
    }
    if (paganteId) {
      if (paganteId === dependenteId) fail('A pessoa já responde por si mesma.');
      const [g] = await q('SELECT perfil, situacao FROM participantes WHERE id = ?', [paganteId]);
      if (g.perfil === 'participante' || g.situacao !== 'ativo') fail('O responsável precisa ser um pagante ou organizador ativo.');
      const cycle = await q('SELECT id FROM responsaveis WHERE dependente_id = ? AND pagante_id = ? AND fim_em IS NULL', [paganteId, dependenteId]);
      if (cycle.length) fail('Vínculo circular: essa pessoa já é responsável pelo outro.');
    }
    await q('UPDATE responsaveis SET fim_em = CURRENT_TIMESTAMP WHERE dependente_id = ? AND fim_em IS NULL', [dependenteId]);
    if (paganteId) {
      await q('INSERT INTO responsaveis (dependente_id, pagante_id, criado_por) VALUES (?, ?, ?)', [dependenteId, paganteId, user.id]);
    }
    await moveOpen(q, dependenteId, paganteId || dependenteId);
    await audit(q, user, paganteId ? 'vincular' : 'desvincular', 'participante', dependenteId, { pagante_id: paganteId });
    return { ok: true };
  });
}

/** Cria ou redefine o acesso e devolve a senha provisória (mostrada uma única vez). */
async function grantAccess(user, pid, email) {
  const mail = text(email, 'e-mail', { max: 190 }).toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(mail)) fail('E-mail inválido.');
  if (pid === user.participante_id) fail('Para a sua conta, use "Trocar senha".');
  const senha = crypto.randomBytes(9).toString('base64url');
  const hash = await bcrypt.hash(senha, 12);
  await transaction(async (q) => {
    const [p] = await q('SELECT perfil, situacao FROM participantes WHERE id = ? FOR UPDATE', [pid]);
    if (!p) fail('Participante não encontrado.', 404);
    if (p.situacao !== 'ativo') fail('Cadastro inativo não pode ter acesso.');
    const [dup] = await q('SELECT participante_id FROM usuarios WHERE email = ?', [mail]);
    if (dup && dup.participante_id !== pid) fail('Este e-mail já está em uso.', 409);
    const [u] = await q('SELECT id FROM usuarios WHERE participante_id = ?', [pid]);
    if (u) {
      await q('UPDATE usuarios SET email = ?, senha_hash = ?, trocar_senha = 1, ativo = 1 WHERE id = ?', [mail, hash, u.id]);
      await q('DELETE FROM sessoes WHERE usuario_id = ?', [u.id]);
    } else {
      await q('INSERT INTO usuarios (participante_id, email, senha_hash) VALUES (?, ?, ?)', [pid, mail, hash]);
    }
    await audit(q, user, 'liberar_acesso', 'participante', pid, { email: mail });
  });
  return { senha_provisoria: senha };
}

async function revokeAccess(user, pid) {
  if (pid === user.participante_id) fail('Você não pode remover o seu próprio acesso.');
  await transaction(async (q) => {
    await q('UPDATE usuarios SET ativo = 0 WHERE participante_id = ?', [pid]);
    await q('DELETE FROM sessoes WHERE usuario_id IN (SELECT id FROM usuarios WHERE participante_id = ?)', [pid]);
    await audit(q, user, 'bloquear_acesso', 'participante', pid);
  });
  return { ok: true };
}

/** Dados do próprio usuário. O identificador vem sempre da sessão. */
async function meuPerfil(user) {
  const [p] = await query(
    `SELECT p.nome_completo, p.data_nascimento, p.telefone, p.foto, p.perfil, u.email, g.nome_completo AS responsavel_nome
     FROM participantes p JOIN usuarios u ON u.participante_id = p.id
     LEFT JOIN responsaveis r ON r.dependente_id = p.id AND r.fim_em IS NULL
     LEFT JOIN participantes g ON g.id = r.pagante_id WHERE p.id = ?`, [user.participante_id]);
  return p;
}

/** Só estes campos podem ser alterados pela própria pessoa; perfil, situação e vínculos são ignorados. */
async function salvarPerfil(user, body) {
  const [nome, nascimento, telefone, , foto] = parse({ ...body, perfil: user.perfil, situacao: 'ativo', observacoes: null });
  const email = text(body.email, 'e-mail', { max: 190 }).toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email)) fail('E-mail inválido.');
  if (email !== user.email) {
    const [u] = await query('SELECT senha_hash FROM usuarios WHERE id = ?', [user.id]);
    if (typeof body.senha_atual !== 'string' || !(await bcrypt.compare(body.senha_atual, u.senha_hash))) {
      fail('Para trocar o e-mail, informe a senha atual.');
    }
  }
  await transaction(async (q) => {
    const [dup] = await q('SELECT id FROM usuarios WHERE email = ?', [email]);
    if (dup && dup.id !== user.id) fail('Este e-mail já está em uso.', 409);
    await q('UPDATE participantes SET nome_completo = ?, data_nascimento = ?, telefone = ?, foto = ? WHERE id = ?',
      [nome, nascimento, telefone, foto, user.participante_id]);
    await q('UPDATE usuarios SET email = ? WHERE id = ?', [email, user.id]);
    await audit(q, user, 'editar_perfil', 'participante', user.participante_id, { nome, email });
  });
  return { ok: true };
}

module.exports = { meuPerfil, salvarPerfil, list, create, update, setResponsavel, grantAccess, revokeAccess, id };
