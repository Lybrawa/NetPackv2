-- Uso diario del asistente de rastreo (Workers AI), para no salir de la cuota gratuita.
-- quien: huella SHA-256 de la IP con el día (no se guarda la IP); '*' es el total del día.
CREATE TABLE ai_usage (
  quien TEXT NOT NULL,
  dia   TEXT NOT NULL,
  n     INTEGER NOT NULL,
  PRIMARY KEY (quien, dia)
);
