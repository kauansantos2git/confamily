-- Agrupa os lançamentos feitos num mesmo recebimento (várias parcelas de uma vez).
ALTER TABLE pagamentos ADD COLUMN lote VARCHAR(64) NULL, ADD INDEX idx_pagamentos_lote (lote);
