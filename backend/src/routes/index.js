const express = require('express');
const auth = require('../controllers/auth');
const pessoas = require('../controllers/pessoas');
const fin = require('../controllers/financeiro');
const ev = require('../controllers/eventos');
const chat = require('../controllers/chat');
const caixa = require('../services/caixa');
const carrossel = require('../services/carrossel');
const m = require('../middlewares/auth');
const { loginLimit } = require('../middlewares/security');

// Express 4 não captura erros de funções async sozinho.
const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);
const router = express.Router();

router.post('/auth/login', loginLimit, h(auth.login));
router.post('/auth/logout', h(auth.logout));

router.use(m.requireAuth);
router.get('/auth/me', h(auth.me));
router.put('/auth/senha', h(auth.senha));

router.use(m.requirePasswordChanged);
// Disponível a todos os autenticados
router.get('/eventos', h(ev.listar));
router.get('/eventos/:id', h(ev.obter));
router.get('/chat', h(chat.listar));
router.get('/chat/stream', h(chat.stream));
router.post('/chat', h(chat.enviar));
router.put('/chat/:id', h(chat.editar));
router.delete('/chat/:id', h(chat.apagar));
router.post('/midias', express.raw({ type: () => true, limit: '50mb' }), h(chat.enviarMidia));
router.get('/midias/:id', h(chat.abrirMidia));
router.get('/perfil', h(pessoas.perfil)); // qualquer perfil, sempre os próprios dados
router.put('/perfil', h(pessoas.salvarPerfil));
router.get('/minha-area', m.requireRole('pagante', 'organizador'), h(fin.minhaArea)); // participante não vê finanças
router.post('/cobrancas/escolher', m.requireRole('pagante', 'organizador'), h(fin.escolher));

// Daqui para baixo, somente organizadores.
router.get('/carrossel', h(async (req, res) => res.json(await carrossel.listar())));
router.use(m.requireRole('organizador'));
router.put('/carrossel', h(async (req, res) => res.json(await carrossel.salvar(req.user, req.body.itens))));
router.post('/eventos', h(ev.criar));
router.put('/eventos/:id', h(ev.editar));
router.delete('/eventos/:id', h(ev.excluir));
router.put('/eventos/:id/status', h(ev.status));
router.post('/eventos/:id/financeiro', h(ev.financeiro));
router.put('/eventos/:id/imagens', h(ev.imagens));
router.post('/eventos/:id/itens', h(ev.criarItem));
router.put('/eventos/:id/ordem', h(ev.ordenar));
router.put('/itens/:id', h(ev.editarItem));
router.delete('/itens/:id', h(ev.excluirItem));
router.put('/cobrancas/:id/evento', h(fin.vincularEvento));
router.get('/participantes', h(pessoas.list));
router.post('/participantes', h(pessoas.create));
router.put('/participantes/:id', h(pessoas.update));
router.put('/participantes/:id/responsavel', h(pessoas.responsavel));
router.post('/participantes/:id/acesso', h(pessoas.grant));
router.delete('/participantes/:id/acesso', h(pessoas.revoke));
router.get('/dashboard', h(fin.dashboard));
router.get('/caixa', h(async (req, res) => res.json(await caixa.extrato(req.query.evento))));
router.post('/caixa/entradas', h(async (req, res) => res.status(201).json(await caixa.registrar(req.user, 'entrada', req.body))));
router.post('/caixa/transferencias', h(async (req, res) => res.status(201).json(await caixa.registrar(req.user, 'transferencia', req.body))));
router.get('/relatorios', h(fin.relatorios));
router.get('/parcelas', h(fin.parcelas));
router.get('/cobrancas/pendentes', h(fin.pendentes));
router.post('/cobrancas', h(fin.criarCobranca));
router.post('/parcelas/:id/cancelar', h(fin.cancelarParcela));
router.put('/cobrancas/:id', h(fin.editarCobranca));
router.put('/parcelas/:id', h(fin.editarParcela));
router.put('/despesas/:id', h(fin.editarDespesa));
router.get('/historico/:entidade/:id', h(fin.historico));
router.get('/relatorios/pdf/:tipo', h(fin.pdf));
router.post('/pagamentos/lote', h(fin.registrarLote));
router.get('/pagamentos', h(fin.pagamentos));
router.post('/pagamentos', h(fin.registrarPagamento));
router.post('/pagamentos/:id/estornar', h(fin.estornar));
router.get('/despesas', h(fin.despesas));
router.post('/despesas', h(fin.criarDespesa));
router.post('/despesas/:id/cancelar', h(fin.cancelarDespesa));

module.exports = router;
