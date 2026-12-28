const env = require('../config/env');

function headers(req, res, next) {
  res.set({
    'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'same-origin',
  });
  if (env.production) res.set('Strict-Transport-Security', 'max-age=31536000');
  next();
}

/** CSRF: escritas exigem um cabeçalho que outro site não consegue enviar (além do cookie SameSite). */
function csrf(req, res, next) {
  if (!['GET', 'HEAD'].includes(req.method) && req.get('X-Requested-With') !== 'confamily') {
    return res.status(403).json({ erro: 'Requisição não autorizada.' });
  }
  return next();
}

const attempts = new Map();
/** Limita tentativas de login por endereço (em memória; suficiente para um único servidor). */
function loginLimit(req, res, next) {
  const now = Date.now();
  const k = req.ip;
  const a = attempts.get(k) && attempts.get(k).until > now ? attempts.get(k) : { n: 0, until: now + 15 * 60000 };
  a.n += 1;
  attempts.set(k, a);
  if (a.n > 20) return res.status(429).json({ erro: 'Muitas tentativas. Aguarde alguns minutos.' });
  return next();
}

module.exports = { headers, csrf, loginLimit };
