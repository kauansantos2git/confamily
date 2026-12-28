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
