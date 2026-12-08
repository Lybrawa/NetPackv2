# Data Model: NetPack

The source of truth is `migrations/0001_esquema.sql`. Money is stored in whole céntimos, weight in
grams and timestamps as ISO 8601 in UTC.

## Entities

| Tabla | Campos principales | Reglas |
| --- | --- | --- |
| `agencies` | code, name, city, department, address, hours, map_x, map_y, pay_holder, pay_account, pay_cci, qr_image, active | code único (HMG, PIS, LIM, HYO) |
| `users` | username, name, role (`admin`/`atencion`/`chofer`), agency_id, vehicle_id, pass_hash, pass_salt, must_change, active, failed, locked_until | atención requiere agency_id; chofer requiere vehicle_id |
| `sessions` | token_hash, user_id, expires_at | 12 h; se borran al desactivar al usuario |
| `vehicles` | plate, model, route_id, active | placa única |
| `routes` / `route_stops` | name; (route_id, seq, agency_id) | paradas en orden |
| `tariffs` | origin_id, dest_id, route_id, base_cents, per_kg_cents, fragile_cents, valid_from | vigente = la de mayor valid_from ≤ ahora |
| `settings` | key, value | `box_cents`, `envelope_cents`, `home_cents` |
| `counters` | year, last | correlativo por año |
| `shipments` | code, origin_id, dest_id, route_id, remitente y destinatario, description, weight_g, dims, declared_cents, packaging, fragile, no_flip, liquids, delivery_type, desglose (base, extra, packaging, fragile, home, total), pay_mode, pay_status, status, current_agency_id, vehicle_id, loaded, last_move_at | código único |
| `events` | shipment_id, type, agency_id, user_id, vehicle_id, at, note | inmutable (triggers) |
| `payments` | shipment_id, method, amount_cents, op_number, proof, status, agency_id, created_by, verified_by, verified_at | único (method, op_number) |
| `deliveries` | shipment_id, receiver_doc, photo, user_id, agency_id, at | una por guía |

## Estados de una guía

```text
registrada ──salida──▶ en_transito ──llegada (parada)──▶ en_parada ──salida──▶ en_transito
                                   └─llegada (destino)──▶ en_destino ──entrega──▶ entregada
```

Eventos que no cambian el estado: `cargada` y `descargada` (chofer), `faltante`, `pago_registrado`,
`pago_verificado`, `pago_rechazado`.

## Pago

`pay_mode`: `origen` | `contraentrega`. `pay_status`: `pendiente` → `por_verificar` → `pagado`
(o de vuelta a `pendiente` si se rechaza). Efectivo pasa directo a `pagado`.
