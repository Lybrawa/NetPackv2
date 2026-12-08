-- NetPack: datos iniciales. Coordenadas en el mapa assets/peru-centro.svg (viewBox 0 0 1000 598).

INSERT INTO agencies (id, code, name, city, department, address, map_x, map_y) VALUES
  (1, 'HMG', 'Huamanga',    'Ayacucho',   'Ayacucho', 'Jr. 28 de Julio 312, Ayacucho',      779, 386),
  (2, 'PIS', 'Pisco',       'Pisco',      'Ica',      'Av. Fermín Tangüis 140, Ica',        450, 480),
  (3, 'LIM', 'Lima Centro', 'Lima',       'Lima',     'Av. Luna Pizarro 455, La Victoria',  309, 196),
  (4, 'HYO', 'Huancayo',    'Huancayo',   'Junín',    'Calle Real 980, Junín',              615, 199);

INSERT INTO routes (id, name) VALUES
  (1, 'Huamanga, Pisco, Lima Centro'),
  (2, 'Lima Centro, Pisco, Huamanga'),
  (3, 'Huamanga, Huancayo'),
  (4, 'Huancayo, Huamanga'),
  (5, 'Huancayo, Lima Centro'),
  (6, 'Lima Centro, Huancayo');

INSERT INTO route_stops (route_id, seq, agency_id) VALUES
  (1, 1, 1), (1, 2, 2), (1, 3, 3),
  (2, 1, 3), (2, 2, 2), (2, 3, 1),
  (3, 1, 1), (3, 2, 4),
  (4, 1, 4), (4, 2, 1),
  (5, 1, 4), (5, 2, 3),
  (6, 1, 3), (6, 2, 4);

-- Precio hasta 1 kg, por kg adicional y recargo frágil, en céntimos.
INSERT INTO tariffs (origin_id, dest_id, route_id, base_cents, per_kg_cents, fragile_cents, valid_from) VALUES
  (1, 3, 1, 1500, 350, 500, '2026-01-01T05:00:00.000Z'),
  (1, 2, 1, 1200, 250, 400, '2026-01-01T05:00:00.000Z'),
  (2, 3, 1, 1000, 200, 300, '2026-01-01T05:00:00.000Z'),
  (3, 1, 2, 1500, 350, 500, '2026-01-01T05:00:00.000Z'),
  (3, 2, 2, 1000, 200, 300, '2026-01-01T05:00:00.000Z'),
  (2, 1, 2, 1200, 250, 400, '2026-01-01T05:00:00.000Z'),
  (1, 4, 3, 1300, 300, 400, '2026-01-01T05:00:00.000Z'),
  (4, 1, 4, 1300, 300, 400, '2026-01-01T05:00:00.000Z'),
  (4, 3, 5, 1300, 300, 400, '2026-01-01T05:00:00.000Z'),
  (3, 4, 6, 1300, 300, 400, '2026-01-01T05:00:00.000Z');

INSERT INTO vehicles (id, plate, model, route_id) VALUES
  (1, 'ATQ-482', 'Hyundai H-1 furgón', 1),
  (2, 'BKR-907', 'Toyota Hiace', 2),
  (3, 'CLD-215', 'JAC Sunray', 3);

INSERT INTO settings (key, value) VALUES
  ('box_cents', '500'),
  ('envelope_cents', '200'),
  ('home_cents', '800');

-- Cuenta de administración. Su contraseña inicial sale del secreto ADMIN_INITIAL_PASSWORD
-- en el primer ingreso y se pide cambiarla de inmediato.
INSERT INTO users (username, name, role, must_change) VALUES ('admin', 'Administración', 'admin', 1);
