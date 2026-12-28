const chat = require('../services/chat');
const midias = require('../services/midias');
const auth = require('../services/auth');
const { readToken } = require('../middlewares/auth');
const { id } = require('../services/util');

module.exports = {
  listar: async (req, res) => res.json(await chat.listar(req.user, req.query.antes)),
  enviar: async (req, res) => res.status(201).json(await chat.enviar(req.user, req.body)),
  editar: async (req, res) => res.json(await chat.editar(req.user, id(req.params.id), req.body)),
  apagar: async (req, res) => res.json(await chat.apagar(req.user, id(req.params.id))),
  /** Tempo real por Server-Sent Events; a sessão é reconferida a cada 25 segundos. */
  stream(req, res) {
    res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.flushHeaders();
    res.write('retry: 3000\n\n');
    const sair = chat.conectar(res);
    const token = readToken(req);
    const ping = setInterval(async () => {
      if (await auth.userFromToken(token).catch(() => null)) res.write(': ping\n\n');
      else res.end();
    }, 25000);
    req.on('close', () => { clearInterval(ping); sair(); });
  },
  enviarMidia: async (req, res) => res.status(201).json(await midias.salvar(req.user, req.body, req.get('Content-Type'))),
  async abrirMidia(req, res) {
    const { caminho, mime } = await midias.abrir(req.user, id(req.params.id));
    res.set({ 'Content-Type': mime, 'Content-Disposition': 'inline', 'Cache-Control': 'private, max-age=3600',
      'Content-Security-Policy': "default-src 'none'; sandbox" });
    res.sendFile(caminho, { cacheControl: false });
  },
};
