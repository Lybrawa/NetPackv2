# Tasks: NetPack, envío y rastreo de encomiendas

**Input**: plan.md, data-model.md, contracts/api.md, spec.md

## Phase 1: Setup

- [x] T001 Crear `package.json`, `wrangler.jsonc`, `.gitignore` y `public/_headers`
- [x] T002 Copiar del prototipo los assets usados a `public/assets/`

## Phase 2: Foundational

- [x] T003 Escribir `migrations/0001_esquema.sql` (tablas, índices, triggers de eventos inmutables)
- [x] T004 Escribir `migrations/0002_datos_iniciales.sql` (agencias, rutas, tarifas, vehículos, admin)
- [x] T005 [P] Dominio: `src/domain/pricing.js`, `status.js`, `permissions.js`, `mask.js`, `validate.js`, `time.js`
- [x] T006 [P] Pruebas de dominio en `test/domain.test.js` (`npm test`)
- [x] T007 `src/http.js` y `src/auth.js` (PBKDF2, sesiones, bloqueo)
- [x] T008 `src/worker.js` con enrutador y control de rol por ruta
- [x] T009 Frontend base: `public/index.html`, `app.css`, `story.js`, `app.js` (enrutador, sesión, tema)

## Phase 3: US1 Registro (P1)

- [x] T010 [US1] API `catalog`, `quote`, `shipments` (POST/GET) en `src/api/shipments.js`
- [x] T011 [US1] Vista de registro en pasos con resumen en vivo y etiqueta con QR real

## Phase 4: US2 Rastreo público (P1)

- [x] T012 [US2] API `public/track` e `info` en `src/api/public.js`
- [x] T013 [US2] Vista de rastreo con mapa, línea de tiempo y datos enmascarados

## Phase 5: US3 Llegadas y salidas (P1)

- [x] T014 [US3] API `movement/*` en `src/api/movement.js`
- [x] T015 [US3] Vista de llegadas y salidas con escaneo

## Phase 6: US4 Entregas y US5 Pagos (P2)

- [x] T016 [US4] API `delivery/*`; vista de entregas con validación de DNI y foto reducida
- [x] T017 [US5] API `payments/*`; vista de pagos con QR de la agencia y verificación

## Phase 7: US6 Chofer (P2)

- [x] T018 [US6] API `driver/*`; vista del chofer con escaneo por cámara

## Phase 8: US7 Panel y US8 Administración (P3)

- [x] T019 [US7] API `panel`; tablero, mapa de la red, pendientes y últimas encomiendas
- [x] T020 [US8] API `admin/*`; pestañas de usuarios, agencias, vehículos, rutas, tarifas y ajustes

## Phase 9: Polish y despliegue

- [x] T021 Cambio de contraseña obligatorio en el primer ingreso
- [x] T022 Prueba de humo con `wrangler dev` (registro → salida → llegada → pago → entrega → rastreo)
- [x] T023 Crear D1 remoto, aplicar migraciones, secreto del admin y `wrangler deploy`
- [x] T024 `quickstart.md` con los comandos de operación
- [x] T025 Mi perfil (foto, nombre, celular, correo, contraseña) con migración `0003_perfil.sql`; fondo de courier (muelle de noche y de día según el tema) y botón de tema arriba a la derecha
- [x] T026 Archivos en R2 (bucket `netpack-media`): fotos y videos del sitio en `sitio/` (`npm run media:remote`), fotos de perfil, entregas, constancias y QR subidos por el Worker; `GET /media/*` sirve los públicos y exige sesión para los privados

## Dependencies

Phase 2 bloquea al resto. US1 antes de US2–US6 (necesitan guías). US7 y US8 al final.
