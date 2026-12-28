const { AppError } = require('../services/util');

// eslint-disable-next-line no-unused-vars
module.exports = (err, req, res, next) => {
  if (err instanceof AppError) return res.status(err.status).json({ erro: err.message });
  if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ erro: 'Este registro já foi enviado ou já existe.' });
  if (err.code === 'ER_LOCK_DEADLOCK') return res.status(409).json({ erro: 'Outra pessoa alterou os dados agora. Tente de novo.' });
  if (err.type === 'entity.too.large') return res.status(413).json({ erro: 'Arquivo grande demais.' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ erro: 'Dados inválidos.' });
  console.error(err);
  return res.status(500).json({ erro: 'Erro interno. Tente novamente.' });
};
