const env = require('../config/env');

class AppError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (message, status = 400) => { throw new AppError(status, message); };

const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: env.timezone }).format(new Date());

function text(value, label, { max = 150, required = true } = {}) {
  const s = typeof value === 'string' ? value.trim() : '';
  if (!s) { if (required) fail(`Informe: ${label}.`); return null; }
  if (s.length > max) fail(`${label}: máximo de ${max} caracteres.`);
  return s;
}
function id(value, label = 'identificador') {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) fail(`${label} inválido.`);
  return n;
}
function cents(value, label = 'Valor') {
  if (!Number.isInteger(value) || value <= 0 || value > 100000000) fail(`${label} inválido.`);
  return value;
}
function date(value, label = 'Data') {
  const ok = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().startsWith(value);
  if (!ok) fail(`${label} inválida.`);
  return value;
}
function oneOf(value, list, label) {
  if (!list.includes(value)) fail(`${label} inválido(a).`);
  return value;
}

/** Divide em partes iguais; os centavos que sobram vão para a última parcela. */
function splitCents(total, n) {
  const base = Math.floor(total / n);
  return Array.from({ length: n }, (_, i) => (i === n - 1 ? total - base * (n - 1) : base));
}

/** Soma meses mantendo o dia; se o mês for curto, usa o último dia dele. */
function addMonths(iso, months) {
  const [y, m, d] = iso.split('-').map(Number);
  const last = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, last))).toISOString().slice(0, 10);
}

const audit = (q, user, acao, entidade, entidadeId, detalhes) => q(
  'INSERT INTO auditoria (usuario_id, acao, entidade, entidade_id, detalhes) VALUES (?, ?, ?, ?, ?)',
  [user.id, acao, entidade, entidadeId, detalhes ? JSON.stringify(detalhes) : null],
);

module.exports = { AppError, fail, today, text, id, cents, date, oneOf, splitCents, addMonths, audit };
