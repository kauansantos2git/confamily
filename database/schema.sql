-- Esquema completo (equivale a todas as migrations). Recomendado: npm run migrate
-- Confamily · Etapa 1. Valores monetários sempre em CENTAVOS (inteiros).

CREATE TABLE participantes (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  nome_completo VARCHAR(150) NOT NULL,
  data_nascimento DATE NULL,
  telefone VARCHAR(30) NULL,
  observacoes VARCHAR(500) NULL,
  foto MEDIUMTEXT NULL,
  perfil ENUM('participante','pagante','organizador') NOT NULL DEFAULT 'participante',
  situacao ENUM('ativo','inativo') NOT NULL DEFAULT 'ativo',
  criado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE usuarios (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  participante_id INT UNSIGNED NOT NULL UNIQUE,
  email VARCHAR(190) NOT NULL UNIQUE,
  senha_hash VARCHAR(100) NOT NULL,
  trocar_senha TINYINT NOT NULL DEFAULT 1,
  ativo TINYINT NOT NULL DEFAULT 1,
  criado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (participante_id) REFERENCES participantes(id)
) ENGINE=InnoDB;

CREATE TABLE sessoes (
  token_hash CHAR(64) PRIMARY KEY,
  usuario_id INT UNSIGNED NOT NULL,
  expira_em BIGINT NOT NULL,
  FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE responsaveis (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  dependente_id INT UNSIGNED NOT NULL,
  pagante_id INT UNSIGNED NOT NULL,
  inicio_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  fim_em TIMESTAMP NULL DEFAULT NULL,
  criado_por INT UNSIGNED NOT NULL,
  INDEX (dependente_id, fim_em),
  INDEX (pagante_id, fim_em),
  FOREIGN KEY (dependente_id) REFERENCES participantes(id),
  FOREIGN KEY (pagante_id) REFERENCES participantes(id),
  FOREIGN KEY (criado_por) REFERENCES usuarios(id)
) ENGINE=InnoDB;

CREATE TABLE cobrancas (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  descricao VARCHAR(150) NOT NULL,
  num_parcelas INT NOT NULL DEFAULT 1,
  chave_idempotencia VARCHAR(64) NOT NULL UNIQUE,
  criado_por INT UNSIGNED NOT NULL,
  criado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (criado_por) REFERENCES usuarios(id)
) ENGINE=InnoDB;

CREATE TABLE parcelas (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  cobranca_id INT UNSIGNED NOT NULL,
  participante_id INT UNSIGNED NOT NULL,
  pagante_id INT UNSIGNED NOT NULL,
  numero INT NOT NULL,
  valor_centavos INT UNSIGNED NOT NULL,
  vencimento DATE NOT NULL,
  cancelada_em TIMESTAMP NULL DEFAULT NULL,
  cancelada_por INT UNSIGNED NULL,
  motivo_cancelamento VARCHAR(300) NULL,
  UNIQUE (cobranca_id, participante_id, numero),
  INDEX (participante_id),
  INDEX (pagante_id),
  FOREIGN KEY (cobranca_id) REFERENCES cobrancas(id),
  FOREIGN KEY (participante_id) REFERENCES participantes(id),
  FOREIGN KEY (pagante_id) REFERENCES participantes(id),
  FOREIGN KEY (cancelada_por) REFERENCES usuarios(id)
) ENGINE=InnoDB;

-- Pagamentos nunca são alterados nem apagados: a correção é um lançamento de estorno.
CREATE TABLE pagamentos (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  parcela_id INT UNSIGNED NOT NULL,
  participante_id INT UNSIGNED NOT NULL,
  pagante_id INT UNSIGNED NOT NULL,
  tipo ENUM('pagamento','estorno') NOT NULL DEFAULT 'pagamento',
  valor_centavos INT UNSIGNED NOT NULL,
  data_pagamento DATE NOT NULL,
  forma ENUM('pix','dinheiro','cartao','transferencia') NOT NULL,
  observacao VARCHAR(300) NULL,
  estorno_de_id INT UNSIGNED NULL UNIQUE,
  chave_idempotencia VARCHAR(64) NOT NULL UNIQUE,
  registrado_por INT UNSIGNED NOT NULL,
  criado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX (parcela_id),
  INDEX (pagante_id),
  FOREIGN KEY (parcela_id) REFERENCES parcelas(id),
  FOREIGN KEY (participante_id) REFERENCES participantes(id),
  FOREIGN KEY (pagante_id) REFERENCES participantes(id),
  FOREIGN KEY (estorno_de_id) REFERENCES pagamentos(id),
  FOREIGN KEY (registrado_por) REFERENCES usuarios(id)
) ENGINE=InnoDB;

CREATE TABLE despesas (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  descricao VARCHAR(150) NOT NULL,
  categoria VARCHAR(60) NOT NULL,
  valor_centavos INT UNSIGNED NOT NULL,
  data_despesa DATE NOT NULL,
  observacoes VARCHAR(500) NULL,
  criado_por INT UNSIGNED NOT NULL,
  criado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  cancelada_em TIMESTAMP NULL DEFAULT NULL,
  cancelada_por INT UNSIGNED NULL,
  motivo_cancelamento VARCHAR(300) NULL,
  FOREIGN KEY (criado_por) REFERENCES usuarios(id),
  FOREIGN KEY (cancelada_por) REFERENCES usuarios(id)
) ENGINE=InnoDB;

CREATE TABLE auditoria (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  usuario_id INT UNSIGNED NOT NULL,
  acao VARCHAR(60) NOT NULL,
  entidade VARCHAR(40) NOT NULL,
  entidade_id INT UNSIGNED NOT NULL,
  detalhes TEXT NULL,
  criado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX (entidade, entidade_id),
  FOREIGN KEY (usuario_id) REFERENCES usuarios(id)
) ENGINE=InnoDB;
-- Agrupa os lançamentos feitos num mesmo recebimento (várias parcelas de uma vez).
ALTER TABLE pagamentos ADD COLUMN lote VARCHAR(64) NULL, ADD INDEX idx_pagamentos_lote (lote);
CREATE TABLE midias (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  arquivo VARCHAR(64) NOT NULL UNIQUE,
  mime VARCHAR(60) NOT NULL,
  tamanho INT UNSIGNED NOT NULL,
  enviado_por INT UNSIGNED NOT NULL,
  criado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (enviado_por) REFERENCES usuarios(id)
) ENGINE=InnoDB;

CREATE TABLE eventos (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  nome VARCHAR(150) NOT NULL,
  data_inicio DATE NOT NULL,
  data_fim DATE NOT NULL,
  checkin VARCHAR(5) NULL,
  checkout VARCHAR(5) NULL,
  descricao TEXT NULL,
  regras TEXT NULL,
  tipo ENUM('livre','contribuicao','colaborativo') NOT NULL,
  status ENUM('aberto','finalizado') NOT NULL DEFAULT 'aberto',
  financeiro_em TIMESTAMP NULL DEFAULT NULL,
  criado_por INT UNSIGNED NOT NULL,
  criado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX (status, data_fim),
  FOREIGN KEY (criado_por) REFERENCES usuarios(id)
) ENGINE=InnoDB;

CREATE TABLE evento_imagens (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  evento_id INT UNSIGNED NOT NULL,
  midia_id INT UNSIGNED NOT NULL,
  ordem INT NOT NULL,
  INDEX (evento_id, ordem),
  FOREIGN KEY (evento_id) REFERENCES eventos(id) ON DELETE CASCADE,
  FOREIGN KEY (midia_id) REFERENCES midias(id)
) ENGINE=InnoDB;

CREATE TABLE evento_itens (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  evento_id INT UNSIGNED NOT NULL,
  titulo VARCHAR(150) NOT NULL,
  texto TEXT NULL,
  dia DATE NULL,
  horario VARCHAR(30) NULL,
  ordem INT NOT NULL,
  INDEX (evento_id, ordem),
  FOREIGN KEY (evento_id) REFERENCES eventos(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE item_imagens (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  item_id INT UNSIGNED NOT NULL,
  midia_id INT UNSIGNED NOT NULL,
  ordem INT NOT NULL,
  INDEX (item_id, ordem),
  FOREIGN KEY (item_id) REFERENCES evento_itens(id) ON DELETE CASCADE,
  FOREIGN KEY (midia_id) REFERENCES midias(id)
) ENGINE=InnoDB;

CREATE TABLE mensagens (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  usuario_id INT UNSIGNED NOT NULL,
  tipo ENUM('texto','audio','imagem','video') NOT NULL,
  texto VARCHAR(2000) NULL,
  midia_id INT UNSIGNED NULL,
  duracao INT UNSIGNED NULL,
  criado_em BIGINT NOT NULL,
  editado_em BIGINT NULL,
  apagado_em BIGINT NULL,
  apagado_por INT UNSIGNED NULL,
  FOREIGN KEY (usuario_id) REFERENCES usuarios(id),
  FOREIGN KEY (midia_id) REFERENCES midias(id),
  FOREIGN KEY (apagado_por) REFERENCES usuarios(id)
) ENGINE=InnoDB;

ALTER TABLE cobrancas ADD COLUMN evento_id INT UNSIGNED NULL;
ALTER TABLE cobrancas ADD CONSTRAINT fk_cobrancas_evento FOREIGN KEY (evento_id) REFERENCES eventos(id);
ALTER TABLE despesas ADD COLUMN evento_id INT UNSIGNED NULL;
ALTER TABLE despesas ADD CONSTRAINT fk_despesas_evento FOREIGN KEY (evento_id) REFERENCES eventos(id);

CREATE TABLE carrossel_inicio (
  ordem INT UNSIGNED PRIMARY KEY,
  midia_id INT UNSIGNED NULL,
  evento_id INT UNSIGNED NULL,
  FOREIGN KEY (midia_id) REFERENCES midias(id),
  FOREIGN KEY (evento_id) REFERENCES eventos(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Pagante escolhe à vista ou parcelado antes de as parcelas serem geradas.
-- Cobranças antigas ficam com modo_escolha = 0 e não mudam.
ALTER TABLE cobrancas
  ADD COLUMN modo_escolha TINYINT NOT NULL DEFAULT 0,
  ADD COLUMN permite_parcelamento TINYINT NOT NULL DEFAULT 0,
  ADD COLUMN primeiro_vencimento DATE NULL;

CREATE TABLE cobranca_pessoas (
  cobranca_id INT UNSIGNED NOT NULL,
  participante_id INT UNSIGNED NOT NULL,
  valor_centavos INT UNSIGNED NOT NULL,
  num_parcelas INT NULL,
  total_gerado_centavos INT UNSIGNED NULL,
  arredondamento_centavos INT UNSIGNED NULL,
  escolhida_em TIMESTAMP NULL DEFAULT NULL,
  escolhida_por INT UNSIGNED NULL,
  cancelada_em TIMESTAMP NULL DEFAULT NULL,
  PRIMARY KEY (cobranca_id, participante_id),
  INDEX (participante_id),
  FOREIGN KEY (cobranca_id) REFERENCES cobrancas(id),
  FOREIGN KEY (participante_id) REFERENCES participantes(id),
  FOREIGN KEY (escolhida_por) REFERENCES usuarios(id)
) ENGINE=InnoDB;

CREATE TABLE movimentos_caixa (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  tipo ENUM('entrada','transferencia') NOT NULL,
  origem_evento_id INT UNSIGNED NULL,
  destino_evento_id INT UNSIGNED NULL,
  valor_centavos INT UNSIGNED NOT NULL,
  descricao VARCHAR(200) NOT NULL,
  observacoes VARCHAR(500) NULL,
  data_movimento DATE NOT NULL,
  criado_por INT UNSIGNED NULL,
  chave VARCHAR(40) NULL UNIQUE,
  criado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (origem_evento_id) REFERENCES eventos(id),
  FOREIGN KEY (destino_evento_id) REFERENCES eventos(id),
  FOREIGN KEY (criado_por) REFERENCES usuarios(id)
) ENGINE=InnoDB;
CREATE TABLE caixa_trava (id TINYINT PRIMARY KEY) ENGINE=InnoDB;
INSERT INTO caixa_trava VALUES (1);
ALTER TABLE eventos ADD COLUMN saldo_transferido TINYINT NOT NULL DEFAULT 0;
