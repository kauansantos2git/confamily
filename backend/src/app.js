const path = require('path');
const express = require('express');
const { headers, csrf } = require('./middlewares/security');
const routes = require('./routes');
const errors = require('./middlewares/errors');

const app = express();
app.disable('x-powered-by');
// Atrás de um proxy de hospedagem, TRUST_PROXY=1 faz o limite de login valer por visitante.
if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY));
app.use(headers);
app.use('/api', express.json({ limit: '300kb' }), csrf, (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  req.body = req.body || {};
  next();
}, routes);
app.use('/api', (req, res) => res.status(404).json({ erro: 'Rota não encontrada.' }));
app.use(express.static(path.join(__dirname, '../../frontend')));
app.use(errors);

module.exports = app;
