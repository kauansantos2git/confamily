CREATE TABLE carrossel_inicio (
  ordem INT UNSIGNED PRIMARY KEY,
  midia_id INT UNSIGNED NULL,
  evento_id INT UNSIGNED NULL,
  FOREIGN KEY (midia_id) REFERENCES midias(id),
  FOREIGN KEY (evento_id) REFERENCES eventos(id) ON DELETE CASCADE
) ENGINE=InnoDB;
