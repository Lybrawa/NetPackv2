# API contract

All endpoints accept and return JSON. Errors return `{ "error": "mensaje para el usuario" }` with the
matching HTTP status: 400 validation, 401 no session, 403 role or scope, 404 not found, 409 conflict,
429 lockout. Writes require `Content-Type: application/json` and a same-site `Origin`.

## Public

| Método y ruta | Respuesta |
| --- | --- |
| `GET /api/public/track/:code` | estado, eventos (agencia, hora, tipo), origen, destino, ruta con coordenadas, iniciales, contenido, pago, entrega |
| `GET /api/public/info` | agencias activas y tarifas vigentes |

## Session

| Método y ruta | Cuerpo | Notas |
| --- | --- | --- |
| `POST /api/auth/login` | `{username, password}` | cookie `np_s`; 5 fallos → 15 min |
| `POST /api/auth/logout` | | |
| `GET /api/auth/me` | | usuario, rol, agencia, vehículo |
| `POST /api/auth/password` | `{current, next}` | mínimo 8 caracteres |
| `PUT /api/profile` | `{name, phone?, email?, photo?}` | la propia persona; `photo` es data URL ≤ ~100 KB o `null` para quitarla; devuelve `{user}` |

## Atención y administración

| Método y ruta | Cuerpo / query |
| --- | --- |
| `GET /api/panel` | `?agency=` (solo admin) |
| `GET /api/catalog` | agencias, vehículos, destinos con tarifa desde la agencia, ajustes |
| `POST /api/quote` | `{dest_id, weight_kg, packaging, fragile, delivery_type}` |
| `POST /api/shipments` | datos del registro + cobro |
| `GET /api/shipments` | `?status=&limit=` |
| `GET /api/shipments/:code` | detalle completo con eventos y pagos |
| `GET /api/customers/:doc` | últimos datos conocidos de un documento (autocompletar) |
| `GET /api/movement/outgoing` | guías listas para salir de la agencia |
| `POST /api/movement/dispatch` | `{vehicle_id, codes[]}` |
| `GET /api/movement/incoming` | vehículos con guías que pasan o llegan aquí |
| `POST /api/movement/arrive` | `{code}` |
| `POST /api/movement/missing` | `{vehicle_id, codes[], note}` |
| `GET /api/delivery/:code` | resumen para entregar: destinatario, documento, cobro |
| `POST /api/delivery` | `{code, dni, photo?}` |
| `GET /api/payments` | `?status=por_verificar|verificado|rechazado` |
| `POST /api/payments` | `{code, method, op_number?, proof?}` |
| `POST /api/payments/:id/verify` · `/reject` | |
| `GET /api/payments/qr` | QR y cuenta de cobro de la agencia |
| `GET /api/payments/:id/proof` | captura de la constancia |

## Chofer

| Método y ruta | Cuerpo |
| --- | --- |
| `GET /api/driver` | |
| `POST /api/driver/load` · `/unload` | `{code}` |

## Administración

`GET|POST /api/admin/{users,agencies,vehicles,routes,tariffs}`, `PUT /api/admin/{users,agencies,vehicles}/:id`,
`POST /api/admin/users/:id/password`, `PUT /api/admin/settings`.
