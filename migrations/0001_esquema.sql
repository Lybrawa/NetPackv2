-- NetPack: esquema inicial. Dinero en céntimos, peso en gramos, horas ISO 8601 en UTC.

CREATE TABLE agencies (
  id          INTEGER PRIMARY KEY,
  code        TEXT NOT NULL UNIQUE,
  name        TEXT NOT NULL,
  city        TEXT NOT NULL,
  department  TEXT NOT NULL,
  address     TEXT NOT NULL,
  hours       TEXT NOT NULL DEFAULT 'Lunes a sábado de 7:00 a 20:00',
  map_x       REAL NOT NULL,
  map_y       REAL NOT NULL,
  pay_holder  TEXT NOT NULL DEFAULT 'NetPack E.I.R.L.',
  pay_account TEXT NOT NULL DEFAULT '',
  pay_cci     TEXT NOT NULL DEFAULT '',
  qr_image    TEXT,
  active      INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE routes (
  id     INTEGER PRIMARY KEY,
  name   TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE route_stops (
  route_id  INTEGER NOT NULL REFERENCES routes(id),
  seq       INTEGER NOT NULL,
  agency_id INTEGER NOT NULL REFERENCES agencies(id),
  PRIMARY KEY (route_id, seq)
);

CREATE TABLE vehicles (
  id       INTEGER PRIMARY KEY,
  plate    TEXT NOT NULL UNIQUE,
  model    TEXT NOT NULL,
  route_id INTEGER REFERENCES routes(id),
  active   INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE users (
  id           INTEGER PRIMARY KEY,
  username     TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name         TEXT NOT NULL,
  role         TEXT NOT NULL CHECK (role IN ('admin','atencion','chofer')),
  agency_id    INTEGER REFERENCES agencies(id),
  vehicle_id   INTEGER REFERENCES vehicles(id),
  pass_hash    TEXT,
  pass_salt    TEXT,
  must_change  INTEGER NOT NULL DEFAULT 1,
  active       INTEGER NOT NULL DEFAULT 1,
  failed       INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id),
  expires_at TEXT NOT NULL
);
CREATE INDEX sessions_user ON sessions(user_id);

CREATE TABLE tariffs (
  id            INTEGER PRIMARY KEY,
  origin_id     INTEGER NOT NULL REFERENCES agencies(id),
  dest_id       INTEGER NOT NULL REFERENCES agencies(id),
  route_id      INTEGER NOT NULL REFERENCES routes(id),
  base_cents    INTEGER NOT NULL CHECK (base_cents >= 0),
  per_kg_cents  INTEGER NOT NULL CHECK (per_kg_cents >= 0),
  fragile_cents INTEGER NOT NULL CHECK (fragile_cents >= 0),
  valid_from    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  created_by    INTEGER REFERENCES users(id)
);
CREATE INDEX tariffs_pair ON tariffs(origin_id, dest_id, valid_from);

CREATE TABLE settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE counters (
  year INTEGER PRIMARY KEY,
  last INTEGER NOT NULL
);

CREATE TABLE shipments (
  id                INTEGER PRIMARY KEY,
  code              TEXT NOT NULL UNIQUE,
  created_at        TEXT NOT NULL,
  created_by        INTEGER NOT NULL REFERENCES users(id),
  origin_id         INTEGER NOT NULL REFERENCES agencies(id),
  dest_id           INTEGER NOT NULL REFERENCES agencies(id),
  route_id          INTEGER NOT NULL REFERENCES routes(id),
  tariff_id         INTEGER NOT NULL REFERENCES tariffs(id),
  sender_doc_type   TEXT NOT NULL,
  sender_doc        TEXT NOT NULL,
  sender_name       TEXT NOT NULL,
  sender_phone      TEXT NOT NULL,
  sender_email      TEXT,
  rcpt_doc_type     TEXT NOT NULL,
  rcpt_doc          TEXT NOT NULL,
  rcpt_name         TEXT NOT NULL,
  rcpt_phone        TEXT NOT NULL,
  rcpt_address      TEXT,
  description       TEXT NOT NULL,
  weight_g          INTEGER NOT NULL CHECK (weight_g > 0),
  dims              TEXT,
  declared_cents    INTEGER NOT NULL DEFAULT 0,
  packaging         TEXT NOT NULL CHECK (packaging IN ('propio','caja','sobre')),
  fragile           INTEGER NOT NULL DEFAULT 0,
  no_flip           INTEGER NOT NULL DEFAULT 0,
  liquids           INTEGER NOT NULL DEFAULT 0,
  delivery_type     TEXT NOT NULL CHECK (delivery_type IN ('agencia','domicilio')),
  base_cents        INTEGER NOT NULL,
  extra_cents       INTEGER NOT NULL,
  packaging_cents   INTEGER NOT NULL,
  fragile_cents     INTEGER NOT NULL,
  home_cents        INTEGER NOT NULL,
  total_cents       INTEGER NOT NULL,
  pay_mode          TEXT NOT NULL CHECK (pay_mode IN ('origen','contraentrega')),
  pay_status        TEXT NOT NULL CHECK (pay_status IN ('pendiente','por_verificar','pagado')),
  status            TEXT NOT NULL CHECK (status IN ('registrada','en_transito','en_parada','en_destino','entregada')),
  current_agency_id INTEGER REFERENCES agencies(id),
  vehicle_id        INTEGER REFERENCES vehicles(id),
  loaded            INTEGER NOT NULL DEFAULT 0,
  last_move_at      TEXT NOT NULL
);
CREATE INDEX shipments_origin ON shipments(origin_id, created_at);
CREATE INDEX shipments_dest ON shipments(dest_id, status);
CREATE INDEX shipments_status ON shipments(status, last_move_at);
CREATE INDEX shipments_vehicle ON shipments(vehicle_id, status);
CREATE INDEX shipments_current ON shipments(current_agency_id, status);
CREATE INDEX shipments_sender ON shipments(sender_doc);

CREATE TABLE events (
  id          INTEGER PRIMARY KEY,
  shipment_id INTEGER NOT NULL REFERENCES shipments(id),
  type        TEXT NOT NULL,
  agency_id   INTEGER REFERENCES agencies(id),
  user_id     INTEGER NOT NULL REFERENCES users(id),
  vehicle_id  INTEGER REFERENCES vehicles(id),
  at          TEXT NOT NULL,
  note        TEXT
);
CREATE INDEX events_shipment ON events(shipment_id, at);
CREATE INDEX events_vehicle ON events(vehicle_id, at);

-- Principio IV: los eventos no se editan ni se borran.
CREATE TRIGGER events_no_update BEFORE UPDATE ON events
BEGIN SELECT RAISE(ABORT, 'Los eventos son inmutables'); END;
CREATE TRIGGER events_no_delete BEFORE DELETE ON events
BEGIN SELECT RAISE(ABORT, 'Los eventos son inmutables'); END;

CREATE TABLE payments (
  id           INTEGER PRIMARY KEY,
  shipment_id  INTEGER NOT NULL REFERENCES shipments(id),
  method       TEXT NOT NULL CHECK (method IN ('efectivo','yape','plin','transferencia')),
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  op_number    TEXT,
  proof        TEXT,
  status       TEXT NOT NULL CHECK (status IN ('por_verificar','verificado','rechazado')),
  agency_id    INTEGER NOT NULL REFERENCES agencies(id),
  created_by   INTEGER NOT NULL REFERENCES users(id),
  created_at   TEXT NOT NULL,
  verified_by  INTEGER REFERENCES users(id),
  verified_at  TEXT
);
CREATE UNIQUE INDEX payments_op ON payments(method, op_number) WHERE op_number IS NOT NULL;
CREATE INDEX payments_agency ON payments(agency_id, status, created_at);
CREATE INDEX payments_shipment ON payments(shipment_id);

CREATE TABLE deliveries (
  shipment_id  INTEGER PRIMARY KEY REFERENCES shipments(id),
  receiver_doc TEXT NOT NULL,
  photo        TEXT,
  user_id      INTEGER NOT NULL REFERENCES users(id),
  agency_id    INTEGER NOT NULL REFERENCES agencies(id),
  at           TEXT NOT NULL
);
