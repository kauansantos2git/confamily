const auth = require('../services/auth');

const COOKIE = 'confamily_sid';
const readToken = (req) => {
  const match = (req.headers.cookie || '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([a-f0-9]{64})`));
  return match ? match[1] : null;
};

async function requireAuth(req, res, next) {
  try {
    req.user = await auth.userFromToken(readToken(req));
    if (!req.user) return res.status(401).json({ erro: 'Faça login para continuar.' });
    return next();
  } catch (e) { return next(e); }
}

/** Obriga a trocar a senha provisória antes de usar o sistema. */
function requirePasswordChanged(req, res, next) {
  if (req.user.trocar_senha) return res.status(403).json({ erro: 'Troque sua senha provisória.', trocar_senha: true });
  return next();
}

const requireRole = (...roles) => (req, res, next) => (
  roles.includes(req.user.perfil) ? next() : res.status(403).json({ erro: 'Você não tem permissão para isso.' })
);

module.exports = { COOKIE, readToken, requireAuth, requirePasswordChanged, requireRole };
