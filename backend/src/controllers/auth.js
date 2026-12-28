const auth = require('../services/auth');
const env = require('../config/env');
const { COOKIE, readToken } = require('../middlewares/auth');

const options = { httpOnly: true, sameSite: 'strict', secure: env.production, path: '/' };

module.exports = {
  async login(req, res) {
    const token = await auth.login(req.body.email, req.body.senha);
    res.cookie(COOKIE, token, { ...options, maxAge: env.sessionHours * 3600000 }).json({ ok: true });
  },
  async logout(req, res) {
    await auth.logout(readToken(req));
    res.clearCookie(COOKIE, options).json({ ok: true });
  },
  me(req, res) {
    const { nome, perfil, email, foto, trocar_senha: trocar, participante_id: pid } = req.user;
    res.json({ nome, perfil, email, foto, trocar_senha: !!trocar, participante_id: pid });
  },
  async senha(req, res) {
    await auth.changePassword(req.user, req.body.atual, req.body.nova);
    res.clearCookie(COOKIE, options).json({ ok: true });
  },
};
