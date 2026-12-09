-- Versión de la caché de consultas: Administración la sube en cada cambio y el Worker deja de usar lo guardado.
CREATE TABLE cache_version (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  v  INTEGER NOT NULL
);
INSERT INTO cache_version (id, v) VALUES (1, 0);
