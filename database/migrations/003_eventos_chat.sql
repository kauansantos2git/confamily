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
