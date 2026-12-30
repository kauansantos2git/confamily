const fs = require('fs/promises');
const path = require('path');
const crypto = require('crypto');
const { query } = require('../config/db');
const { fail } = require('./util');

// Fora da pasta pública: os arquivos só saem pela rota autenticada.
const DIR = process.env.UPLOAD_DIR || path.join(__dirname, '../../uploads');
const MB = 1024 * 1024;
const LIMITES = { image: 8 * MB, audio: 10 * MB, video: 50 * MB };

const inicia = (b, hex) => b.subarray(0, hex.length / 2).toString('hex') === hex;
const ascii = (b, a, z) => b.toString('latin1', a, z);
/** Confere o conteúdo real do arquivo, não só o tipo declarado. */
function detectar(b, declarado) {
  const familia = declarado.split('/')[0];
  if (inicia(b, 'ffd8ff')) return 'image/jpeg';
  if (inicia(b, '89504e470d0a1a0a')) return 'image/png';
  if (ascii(b, 0, 4) === 'GIF8') return 'image/gif';
  if (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WEBP') return 'image/webp';
  if (familia !== 'audio' && familia !== 'video') return null;
  if (inicia(b, '1a45dfa3')) return `${familia}/webm`;
  if (ascii(b, 4, 8) === 'ftyp' && !/^(heic|heix|mif1|avif)/.test(ascii(b, 8, 12))) {
    return familia === 'video' && ascii(b, 8, 10) === 'qt' ? 'video/quicktime' : `${familia}/mp4`;
  }
  if (ascii(b, 0, 4) === 'OggS') return `${familia}/ogg`;
  if (familia === 'audio' && (ascii(b, 0, 3) === 'ID3' || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0))) return 'audio/mpeg';
  return null;
}

async function salvar(user, buffer, declarado) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) fail('Arquivo vazio.');
  const mime = detectar(buffer, String(declarado || ''));
  if (!mime) fail('Tipo de arquivo não permitido. Use foto, vídeo ou áudio.', 415);
  const familia = mime.split('/')[0];
  // Somente organizadores enviam imagens de eventos; o chat aceita de todos (o uso é conferido depois).
  if (buffer.length > LIMITES[familia]) fail(`Arquivo grande demais (máximo ${LIMITES[familia] / MB} MB).`, 413);
  await fs.mkdir(DIR, { recursive: true });
  const arquivo = crypto.randomBytes(24).toString('hex');
  await fs.writeFile(path.join(DIR, arquivo), buffer, { flag: 'wx' });
  const r = await query('INSERT INTO midias (arquivo, mime, tamanho, enviado_por) VALUES (?, ?, ?, ?)', [arquivo, mime, buffer.length, user.id]);
  return { id: r.insertId, mime };
}

/** Só entrega arquivo em uso (evento, cronograma, mensagem visível) ou enviado pela própria pessoa. */
async function abrir(user, midiaId) {
  const [m] = await query('SELECT arquivo, mime, enviado_por FROM midias WHERE id = ?', [midiaId]);
  if (!m) fail('Arquivo não encontrado.', 404);
  if (m.enviado_por !== user.id) {
    const [u] = await query(
      `SELECT (SELECT COUNT(*) FROM evento_imagens WHERE midia_id = ?) + (SELECT COUNT(*) FROM item_imagens WHERE midia_id = ?)
            + (SELECT COUNT(*) FROM mensagens WHERE midia_id = ? AND apagado_em IS NULL)
            + (SELECT COUNT(*) FROM carrossel_inicio WHERE midia_id = ?) AS usos`, [midiaId, midiaId, midiaId, midiaId]);
    if (!Number(u.usos)) fail('Arquivo não encontrado.', 404);
  }
  return { caminho: path.resolve(DIR, m.arquivo), mime: m.mime };
}

/** Apaga do disco e do banco os arquivos que ninguém mais usa. */
async function limpar(ids) {
  for (const id of ids) {
    const [u] = await query(
      `SELECT (SELECT COUNT(*) FROM evento_imagens WHERE midia_id = ?) + (SELECT COUNT(*) FROM item_imagens WHERE midia_id = ?)
            + (SELECT COUNT(*) FROM mensagens WHERE midia_id = ?)
            + (SELECT COUNT(*) FROM carrossel_inicio WHERE midia_id = ?) AS usos`, [id, id, id, id]);
    if (Number(u.usos)) continue;
    const [m] = await query('SELECT arquivo FROM midias WHERE id = ?', [id]);
    if (!m) continue;
    await query('DELETE FROM midias WHERE id = ?', [id]);
    await fs.rm(path.join(DIR, m.arquivo), { force: true });
  }
}

module.exports = { salvar, abrir, limpar, detectar };
