const s = require('../services/financeiro');
const escolhas = require('../services/escolhas');
const relatorioPdf = require('../services/relatorios-pdf');
const { id } = require('../services/util');

module.exports = {
  pendentes: async (req, res) => res.json(await escolhas.pendentes(req.user, false)),
  escolher: async (req, res) => res.status(201).json(await escolhas.escolher(req.user, req.body)),
  registrarLote: async (req, res) => res.status(201).json(await s.registrarLote(req.user, req.body)),
  editarDespesa: async (req, res) => res.json(await s.editarDespesa(req.user, id(req.params.id), req.body)),
  editarParcela: async (req, res) => res.json(await s.editarParcela(req.user, id(req.params.id), req.body)),
  editarCobranca: async (req, res) => res.json(await s.editarCobranca(req.user, id(req.params.id), req.body)),
  historico: async (req, res) => res.json(await s.historico(req.params.entidade, id(req.params.id))),
  async pdf(req, res) {
    const { nome, buffer } = await relatorioPdf.gerar(req.params.tipo, req.query.inicio, req.query.fim);
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${nome}.pdf"` }).send(buffer);
  },
  dashboard: async (req, res) => res.json(await s.dashboard(req.query.evento)),
  minhaArea: async (req, res) => res.json(await s.minhaArea(req.user, req.query.evento)),
  vincularEvento: async (req, res) => res.json(await s.vincularEvento(req.user, id(req.params.id), req.body)),
  relatorios: async (req, res) => res.json(await s.relatorios()),
  parcelas: async (req, res) => res.json(await s.parcelas()),
  criarCobranca: async (req, res) => res.status(201).json(await s.criarCobranca(req.user, req.body)),
  cancelarParcela: async (req, res) => res.json(await s.cancelarParcela(req.user, id(req.params.id), req.body.motivo)),
  pagamentos: async (req, res) => res.json(await s.pagamentos()),
  registrarPagamento: async (req, res) => res.status(201).json(await s.registrarPagamento(req.user, req.body)),
  estornar: async (req, res) => res.status(201).json(await s.estornar(req.user, id(req.params.id), req.body.motivo)),
  despesas: async (req, res) => res.json(await s.despesas()),
  criarDespesa: async (req, res) => res.status(201).json(await s.criarDespesa(req.user, req.body)),
  cancelarDespesa: async (req, res) => res.json(await s.cancelarDespesa(req.user, id(req.params.id), req.body.motivo)),
};
