const s = require('../services/pessoas');
const { id } = require('../services/util');

module.exports = {
  perfil: async (req, res) => res.json(await s.meuPerfil(req.user)),
  salvarPerfil: async (req, res) => res.json(await s.salvarPerfil(req.user, req.body)),
  list: async (req, res) => res.json(await s.list()),
  create: async (req, res) => res.status(201).json(await s.create(req.user, req.body)),
  update: async (req, res) => res.json(await s.update(req.user, id(req.params.id), req.body)),
  responsavel: async (req, res) => res.json(await s.setResponsavel(
    req.user, id(req.params.id), req.body.pagante_id ? id(req.body.pagante_id, 'Responsável') : null)),
  grant: async (req, res) => res.json(await s.grantAccess(req.user, id(req.params.id), req.body.email)),
  revoke: async (req, res) => res.json(await s.revokeAccess(req.user, id(req.params.id))),
};
