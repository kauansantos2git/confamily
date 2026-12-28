// Cria o primeiro organizador. A senha é digitada na hora e nunca fica no código.
const readline = require('readline');
const bcrypt = require('bcrypt');
const { pool, transaction } = require('../src/config/db');

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const lines = rl[Symbol.asyncIterator]();
async function ask(label) {
  process.stdout.write(label);
  return ((await lines.next()).value || '').trim();
}

(async () => {
  const nome = await ask('Nome completo: ');
  const email = (await ask('E-mail: ')).toLowerCase();
  const senha = await ask('Senha (mín. 8 caracteres, aparece na tela): ');
  rl.close();
  if (nome.length < 3 || !/^\S+@\S+\.\S+$/.test(email) || senha.length < 8 || Buffer.byteLength(senha) > 72) {
    throw new Error('Dados inválidos.');
  }
  const hash = await bcrypt.hash(senha, 12);
  await transaction(async (q) => {
    const p = await q("INSERT INTO participantes (nome_completo, perfil) VALUES (?, 'organizador')", [nome]);
    await q('INSERT INTO usuarios (participante_id, email, senha_hash, trocar_senha) VALUES (?, ?, ?, 0)', [p.insertId, email, hash]);
  });
  console.log('Organizador criado.');
  await pool.end();
})().catch((e) => { console.error(e.message); process.exit(1); });
