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
