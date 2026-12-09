# Implementation Plan: NetPack, envío y rastreo de encomiendas

**Branch**: `001-netpack-encomiendas` | **Date**: 2026-12-07 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/001-netpack-encomiendas/spec.md`

## Summary

Un solo Cloudflare Worker sirve la interfaz (Static Assets) y una API JSON bajo `/api/*` sobre una
base D1. La interfaz es la del prototipo aprobado, convertida en una SPA sin framework que pide sus
datos a la API. La lógica de dominio (tarifas, estados, permisos, enmascarado, validaciones) vive en
módulos puros que se prueban con `node --test`.

## Technical Context

**Language/Version**: JavaScript (ES2022, módulos ES) en Workers y en el navegador; Node 22+ para pruebas

**Primary Dependencies**: `wrangler` (solo desarrollo). En el navegador: Lucide (íconos) y
qrcode-generator (QR) desde unpkg; fuentes de Google Fonts

**Storage**: Cloudflare D1 (SQLite). Fotos de entrega y QR de cobro como data URL reducidas (≤ 300 KB)

**Testing**: `node --test` sobre `src/domain/*.js`; prueba de humo con `wrangler dev` y `curl`

**Target Platform**: Cloudflare Workers (plan gratuito) + navegadores modernos (móvil y escritorio)

**Project Type**: aplicación web (Worker + SPA estática en el mismo despliegue)

**Performance Goals**: respuestas de API en < 10 ms de CPU salvo el inicio de sesión; ≤ 6 consultas
D1 por petición típica

**Constraints**: plan gratuito (100k peticiones/día, D1 5M lecturas y 100k escrituras/día, 50
consultas por invocación); R2 dentro de su capa gratuita

**Scale/Scope**: 4 agencias, ~20 usuarios, hasta 500 guías al día

## Constitution Check

| Principio | Cómo se cumple |
| --- | --- |
| I. Cloudflare gratis | Worker + Static Assets + D1 + R2 (capa gratuita). Sin KV de pago ni Durable Objects. Fotos reducidas en el navegador y guardadas en R2. |
| II. Privacidad | `/api/public/track/:code` arma una respuesta propia con iniciales; nunca serializa la fila completa. Prueba de dominio sobre `maskName`. |
| III. Roles | `requireRole()` en cada ruta; atención limitada a su agencia y chofer a su vehículo en el servidor. Pruebas de `can()`. |
| IV. Trazabilidad | Tabla `events` sin UPDATE/DELETE (triggers que abortan). Toda transición pasa por `applyEvent()` en un `batch`. Horas en UTC, se muestran en America/Lima. |
| V. Simplicidad | Un Worker, SQL con `prepare().bind()`, SPA sin framework, sin dependencias de ejecución. |
| VI. Pruebas | `npm test` corre las pruebas de dominio; `npm run deploy` las ejecuta antes de `wrangler deploy`. |

Resultado: sin violaciones.

## Project Structure

### Documentation (this feature)

```text
specs/001-netpack-encomiendas/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/api.md
└── tasks.md
```

### Source Code (repository root)

```text
wrangler.jsonc            # Worker, assets y binding D1
package.json              # scripts: dev, test, deploy, db:*
migrations/
├── 0001_esquema.sql      # tablas, índices y triggers
└── 0002_datos_iniciales.sql  # agencias, rutas, tarifas, vehículos, admin
src/
├── worker.js             # enrutador /api/* y respuesta de assets
├── http.js               # json(), errores, cookies, origen
├── auth.js               # PBKDF2, sesiones, bloqueo por intentos
├── api/                  # un archivo por módulo: public, auth, panel, shipments,
│                         #   movement, delivery, payments, driver, admin
└── domain/               # lógica pura y probada
    ├── pricing.js  status.js  permissions.js  mask.js  validate.js  time.js
public/
├── index.html            # vistas del prototipo, sin datos fijos
├── app.css               # estilos del prototipo
├── app.js                # enrutador, llamadas a la API, render de cada vista
├── story.js              # portada animada (del prototipo)
├── _headers
└── assets/               # video de la Tierra, mapa, logo, fotos
test/
└── domain.test.js
```

**Structure Decision**: un solo paquete con Worker y estáticos, porque un despliegue de Workers con
Static Assets cubre ambos sin costo y sin CORS.

## Complexity Tracking

Sin desviaciones que justificar.
