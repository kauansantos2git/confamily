const s = require('../services/eventos');
const { id } = require('../services/util');

module.exports = {
  listar: async (req, res) => res.json(await s.listar()),
  obter: async (req, res) => res.json(await s.obter(id(req.params.id))),
  criar: async (req, res) => res.status(201).json(await s.criar(req.user, req.body)),
  editar: async (req, res) => res.json(await s.editar(req.user, id(req.params.id), req.body)),
  status: async (req, res) => res.json(await s.mudarStatus(req.user, id(req.params.id), req.body.status)),
  excluir: async (req, res) => res.json(await s.excluir(req.user, id(req.params.id))),
  financeiro: async (req, res) => res.json(await s.habilitarFinanceiro(req.user, id(req.params.id))),
  imagens: async (req, res) => res.json(await s.imagens(req.user, id(req.params.id), req.body.imagens)),
  criarItem: async (req, res) => res.status(201).json(await s.salvarItem(req.user, id(req.params.id), null, req.body)),
  editarItem: async (req, res) => res.json(await s.salvarItem(req.user, null, id(req.params.id), req.body)),
  excluirItem: async (req, res) => res.json(await s.excluirItem(req.user, id(req.params.id))),
  ordenar: async (req, res) => res.json(await s.ordenarItens(req.user, id(req.params.id), req.body.ids)),
};
