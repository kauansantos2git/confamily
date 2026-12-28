const mysql = require('mysql2/promise');
const env = require('./env');

const pool = mysql.createPool({ ...env.db, connectionLimit: 10, dateStrings: true, charset: 'utf8mb4' });

async function query(sql, params = []) {
  const [rows] = await pool.execute(sql, params);
  return rows;
}

/** Executa `fn` numa transação; desfaz tudo se algo falhar. */
async function transaction(fn) {
  const conn = await pool.getConnection();
  try {
    await conn.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
    await conn.beginTransaction();
    const run = async (sql, params = []) => (await conn.execute(sql, params))[0];
    const result = await fn(run);
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

module.exports = { pool, query, transaction };
