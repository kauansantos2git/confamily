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
-- Eventos encerrados antes desta versão não são transferidos sozinhos.
UPDATE eventos SET saldo_transferido = 1 WHERE status = 'finalizado';
