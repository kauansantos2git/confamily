/* Gerador de PDF A4 sem dependências: texto Helvetica, retângulos e a logo (PNG) com transparência. */
const fs = require('fs');
const zlib = require('zlib');
const path = require('path');

const LOGO = path.join(__dirname, '../../../frontend/assets/images/logo-confamily.png');
const W = 595.28;
const H = 841.89;
const AZUL = '#535680';
const TEXTO = '#2F3152';
const SUAVE = '#63657F';
const MARGEM = 45;

/** Lê um PNG RGBA de 8 bits sem entrelaçamento e separa cor e transparência, sem alterar os pixels. */
function lerPng(file) {
  const b = fs.readFileSync(file);
  const width = b.readUInt32BE(16);
  const height = b.readUInt32BE(20);
  if (b[24] !== 8 || b[25] !== 6 || b[28] !== 0) throw new Error('A logo precisa ser um PNG RGBA de 8 bits.');
  const idat = [];
  for (let i = 8; i < b.length;) {
    const len = b.readUInt32BE(i);
    if (b.toString('ascii', i + 4, i + 8) === 'IDAT') idat.push(b.subarray(i + 8, i + 8 + len));
    i += len + 12;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * 4;
  const px = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const filtro = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x += 1) {
      const a = x >= 4 ? px[y * stride + x - 4] : 0;
      const up = y ? px[(y - 1) * stride + x] : 0;
      const c = x >= 4 && y ? px[(y - 1) * stride + x - 4] : 0;
      let pred = 0;
      if (filtro === 1) pred = a;
      else if (filtro === 2) pred = up;
      else if (filtro === 3) pred = (a + up) >> 1;
      else if (filtro === 4) {
        const p = a + up - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - up);
        const pc = Math.abs(p - c);
        pred = pa <= pb && pa <= pc ? a : pb <= pc ? up : c;
      }
      px[y * stride + x] = (raw[y * (stride + 1) + 1 + x] + pred) & 255;
    }
  }
  const rgb = Buffer.alloc(width * height * 3);
  const alpha = Buffer.alloc(width * height);
  for (let i = 0; i < width * height; i += 1) {
    px.copy(rgb, i * 3, i * 4, i * 4 + 3);
    alpha[i] = px[i * 4 + 3];
  }
  return { width, height, rgb: zlib.deflateSync(rgb), alpha: zlib.deflateSync(alpha) };
}
let logoCache;
const logo = () => { logoCache = logoCache || lerPng(LOGO); return logoCache; };

const LARGURAS = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,
  667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,
  556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
const limpar = (s) => String(s ?? '').replace(/[−–—]/g, '-').replace(/\u00a0/g, ' ').replace(/[^\x20-\x7e\xa0-\xff]/g, '?');
const largura = (s, size, bold) => [...limpar(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '')]
  .reduce((t, ch) => t + (LARGURAS[ch.charCodeAt(0) - 32] || 556), 0) * (size / 1000) * (bold ? 1.07 : 1);

/** Quebra o texto em linhas que cabem na coluna (nada é cortado). */
function quebrar(s, max, size, bold) {
  const linhas = [''];
  for (const palavra of limpar(s).split(' ')) {
    const atual = linhas[linhas.length - 1];
    const junta = atual ? `${atual} ${palavra}` : palavra;
    if (largura(junta, size, bold) <= max) { linhas[linhas.length - 1] = junta; continue; }
    let resto = palavra;
    if (atual) linhas.push('');
    while (largura(resto, size, bold) > max && resto.length > 1) {
      let n = resto.length - 1;
      while (n > 1 && largura(resto.slice(0, n), size, bold) > max) n -= 1;
      linhas[linhas.length - 1] = resto.slice(0, n);
      linhas.push('');
      resto = resto.slice(n);
    }
    linhas[linhas.length - 1] = resto;
  }
  return linhas;
}

const cor = (hex) => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(3)).join(' ');
const esc = (s) => limpar(s).replace(/[\\()]/g, '\\$&');

/**
 * secoes: [{ titulo, colunas: [{t, w, dir}], linhas: [[...]], total: [...] | null }]
 * As larguras `w` são proporcionais à área útil.
 */
function gerarPdf({ titulo, periodo, geradoEm, secoes }) {
  const img = logo();
  const paginas = [];
  let ops;
  let y; // distância a partir do topo
  const ret = (x, top, w, h, hex) => ops.push(`${cor(hex)} rg ${x.toFixed(2)} ${(H - top - h).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`);
  const txt = (s, x, base, size = 9, hex = TEXTO, bold = false) => ops.push(
    `BT /${bold ? 'F2' : 'F1'} ${size} Tf ${cor(hex)} rg ${x.toFixed(2)} ${(H - base).toFixed(2)} Td (${esc(s)}) Tj ET`);
  const imagem = (x, top, w) => {
    const h = (w * img.height) / img.width;
    ops.push(`q ${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${x.toFixed(2)} ${(H - top - h).toFixed(2)} cm /Logo Do Q`);
  };
  const util = W - MARGEM * 2;

  const novaPagina = () => {
    ops = [];
    paginas.push(ops);
    // Marca-d'água: a logo original, grande e transparente, sobre um fundo quente bem claro
    // (sem ele, as letras brancas de "family" desapareceriam no papel).
    const mw = 380;
    ops.push('q /Fundo gs');
    const cx = W / 2; const cy = H / 2 - 40; const rx = 215; const ry = 125; const k = 0.5523;
    ops.push(`${cor('#FCA258')} rg ${cx - rx} ${cy} m ${cx - rx} ${cy + ry * k} ${cx - rx * k} ${cy + ry} ${cx} ${cy + ry} c ${cx + rx * k} ${cy + ry} ${cx + rx} ${cy + ry * k} ${cx + rx} ${cy} c ${cx + rx} ${cy - ry * k} ${cx + rx * k} ${cy - ry} ${cx} ${cy - ry} c ${cx - rx * k} ${cy - ry} ${cx - rx} ${cy - ry * k} ${cx - rx} ${cy} c f Q`);
    ops.push('q /Marca gs');
    imagem((W - mw) / 2, H - cy - (mw * img.height) / img.width / 2, mw);
    ops.push('Q');
    // Cabeçalho
    ret(W - MARGEM - 130, 34, 130, 66, '#FFCC58');
    imagem(W - MARGEM - 125, 37, 120);
    txt('Confamily', MARGEM, 52, 18, TEXTO, true);
    txt(titulo, MARGEM, 70, 12, TEXTO, true);
    txt(`Período: ${periodo}`, MARGEM, 84, 9, SUAVE);
    txt(`Gerado em: ${geradoEm}`, MARGEM, 96, 9, SUAVE);
    y = 116;
  };

  const celulas = (colunas, valores, size, bold) => {
    const total = colunas.reduce((s, c) => s + c.w, 0);
    let x = MARGEM;
    return colunas.map((c, i) => {
      const w = (c.w / total) * util;
      const cell = { x, w, dir: c.dir, linhas: quebrar(valores[i] ?? '', w - 10, size, bold) };
      x += w;
      return cell;
    });
  };
  const altura = (cells) => Math.max(...cells.map((c) => c.linhas.length)) * 11 + 8;
  const desenhar = (cells, hex, bold, fundo) => {
    const h = altura(cells);
    if (fundo) ret(MARGEM, y, util, h, fundo);
    for (const c of cells) {
      c.linhas.forEach((l, i) => txt(l, c.dir ? c.x + c.w - 5 - largura(l, 8.5, bold) : c.x + 5, y + 12 + i * 11, 8.5, hex, bold));
    }
    y += h;
    if (!fundo) ret(MARGEM, y - 0.5, util, 0.5, '#E6DCD3');
  };

  novaPagina();
  for (const s of secoes) {
    const cab = celulas(s.colunas, s.colunas.map((c) => c.t), 8.5, true);
    if (y > H - 150) novaPagina();
    const abrir = () => {
      if (s.titulo) { txt(s.titulo, MARGEM, y + 12, 10.5, AZUL, true); y += 19; }
      desenhar(cab, '#FFFFFF', true, AZUL);
    };
    abrir();
    const corpo = s.linhas.length ? s.linhas.map((l) => celulas(s.colunas, l, 8.5, false))
      : [celulas([{ w: 1 }], ['Nenhum registro no período.'], 8.5, false)];
    for (const cells of corpo) {
      if (y + altura(cells) > H - 62) { novaPagina(); abrir(); }
      desenhar(cells, TEXTO, false);
    }
    if (s.total && s.linhas.length) {
      const t = celulas(s.colunas, s.total, 8.5, true);
      if (y + altura(t) > H - 62) { novaPagina(); abrir(); }
      desenhar(t, TEXTO, true, '#FFF3D6');
    }
    y += 16;
  }
  paginas.forEach((pagina, i) => {
    ops = pagina;
    ret(MARGEM, H - 48, util, 1, '#D2B9A3');
    txt('Confamily - organização da confraternização em família', MARGEM, H - 34, 8, SUAVE);
    const num = `Página ${i + 1} de ${paginas.length}`;
    txt(num, W - MARGEM - largura(num, 8), H - 34, 8, SUAVE);
  });

  // Montagem do arquivo
  const objs = [];
  const add = (dict, stream) => { objs.push({ dict, stream }); return objs.length; };
  const catalogo = add('');
  const arvore = add('');
  const f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const imgDict = (extra, len) => `<< /Type /XObject /Subtype /Image /Width ${img.width} /Height ${img.height} /BitsPerComponent 8 /Filter /FlateDecode ${extra} /Length ${len} >>`;
  const mask = add(imgDict('/ColorSpace /DeviceGray', img.alpha.length), img.alpha);
  const logoObj = add(imgDict(`/ColorSpace /DeviceRGB /SMask ${mask} 0 R`, img.rgb.length), img.rgb);
  const gsMarca = add('<< /Type /ExtGState /ca 0.15 >>');
  const gsFundo = add('<< /Type /ExtGState /ca 0.11 >>');
  const res = `<< /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> /XObject << /Logo ${logoObj} 0 R >> /ExtGState << /Marca ${gsMarca} 0 R /Fundo ${gsFundo} 0 R >> >>`;
  const kids = paginas.map((p) => {
    const data = zlib.deflateSync(Buffer.from(p.join('\n'), 'latin1'));
    const conteudo = add(`<< /Filter /FlateDecode /Length ${data.length} >>`, data);
    return add(`<< /Type /Page /Parent ${arvore} 0 R /MediaBox [0 0 ${W} ${H}] /Resources ${res} /Contents ${conteudo} 0 R >>`);
  });
  objs[catalogo - 1].dict = `<< /Type /Catalog /Pages ${arvore} 0 R >>`;
  objs[arvore - 1].dict = `<< /Type /Pages /Count ${kids.length} /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] >>`;

  const partes = [Buffer.from('%PDF-1.5\n%\xe2\xe3\xcf\xd3\n', 'latin1')];
  let pos = partes[0].length;
  const offsets = objs.map((o, i) => {
    const inicio = pos;
    const chunk = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n${o.dict}\n`, 'latin1'),
      ...(o.stream ? [Buffer.from('stream\n'), o.stream, Buffer.from('\nendstream\n')] : []), Buffer.from('endobj\n')]);
    partes.push(chunk);
    pos += chunk.length;
    return inicio;
  });
  partes.push(Buffer.from(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length + 1} /Root ${catalogo} 0 R >>\nstartxref\n${pos}\n%%EOF\n`, 'latin1'));
  return Buffer.concat(partes);
}

module.exports = { gerarPdf };
