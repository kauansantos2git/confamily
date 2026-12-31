const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../../.env') });

module.exports = {
  port: Number(process.env.PORT || 3000),
  production: process.env.NODE_ENV === 'production',
  timezone: process.env.APP_TIMEZONE || 'America/Sao_Paulo',
  sessionHours: Number(process.env.SESSION_HOURS || 12),
  db: {
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME || 'confamily',
    // Bancos na nuvem (ex.: TiDB Cloud) só aceitam conexão criptografada: DB_SSL=true.
    ...(process.env.DB_SSL === 'true' && { ssl: { minVersion: 'TLSv1.2', rejectUnauthorized: true } }),
    // MySQL 8 no próprio computador: permite obter a chave pública sem TLS. Não vale para banco remoto.
    allowPublicKeyRetrieval: ['127.0.0.1', 'localhost', '::1'].includes(process.env.DB_HOST || '127.0.0.1'),
  },
};
