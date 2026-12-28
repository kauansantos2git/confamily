const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const env = require('../src/config/env');

(async () => {
  const conn = await mysql.createConnection({ ...env.db, multipleStatements: true });
  await conn.query('CREATE TABLE IF NOT EXISTS migrations (nome VARCHAR(100) PRIMARY KEY, aplicada_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP)');
  const [done] = await conn.query('SELECT nome FROM migrations');
  const applied = new Set(done.map((r) => r.nome));
  const dir = path.join(__dirname, '../../database/migrations');
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    if (applied.has(file)) continue;
    await conn.query(fs.readFileSync(path.join(dir, file), 'utf8'));
    await conn.execute('INSERT INTO migrations (nome) VALUES (?)', [file]);
    console.log('Aplicada:', file);
  }
  console.log('Banco atualizado.');
  await conn.end();
})().catch((e) => { console.error('Falha na migration:', e.message); process.exit(1); });
