# Constitución de NetPack

NetPack es un sistema de envío y rastreo de encomiendas para agencias en Ayacucho, Ica, Lima
y Junín: registro en ventanilla, cobro, despacho en vehículos, paradas intermedias, entrega
y rastreo público.

## Core Principles

### I. Todo en el plan gratuito de Cloudflare

- La aplicación MUST correr completa en Cloudflare Workers con Static Assets, una base D1 y
  un bucket R2 dentro de su capa gratuita (10 GB, 1 M operaciones de escritura y 10 M de
  lectura al mes).
- NO se usan KV para escrituras frecuentes, colas de pago, pasarelas de pago, SMS ni
  correo transaccional de pago. Agregar un servicio de pago requiere enmendar esta constitución.
- Cada diseño MUST respetar los límites free: 100 000 peticiones/día, 10 ms de CPU por
  petición, D1 de 500 MB con 5 M filas leídas y 100 000 escrituras por día, y como máximo
  50 consultas por invocación.
- Las fotos y videos de la web, y los archivos subidos (fotos de perfil y de entrega,
  constancias, QR de cobro), MUST guardarse en R2; D1 guarda solo su ruta. Los subidos MUST
  comprimirse en el navegador, con un límite de 300 KB cada uno.

Razón: es un proyecto de curso para una empresa pequeña sin presupuesto.

### II. Privacidad del cliente

- El rastreo público MUST mostrar solo el estado, las paradas y nombres reducidos a
  iniciales (por ejemplo "R. A***** M.").
- DNI, teléfono y nombre completo MUST mostrarse solo a personal autenticado.
- Las contraseñas MUST guardarse con PBKDF2-SHA-256 (WebCrypto, 100 000 iteraciones o más)
  y sal única; nunca en texto plano ni en registros.

Razón: los datos de remitentes y destinatarios son datos personales (Ley N.° 29733).

### III. Roles y mínimo privilegio

- Existen tres roles: administración, atención (ligada a una agencia) y chofer (ligado a un
  vehículo).
- Toda ruta de la API MUST validar la sesión y el rol en el servidor; ocultar botones en el
  frontend no cuenta como control de acceso.
- Atención solo opera sobre encomiendas que salen de, pasan por o llegan a su agencia. El
  chofer solo ve y escanea las encomiendas de su vehículo.
- Las sesiones MUST viajar en una cookie `HttpOnly`, `Secure` y `SameSite=Lax`, y caducar.

### IV. Trazabilidad inmutable

- Cada cambio de estado de una encomienda MUST registrarse como un evento nuevo con
  agencia, usuario, vehículo si aplica, y fecha y hora en zona `America/Lima`.
- Los eventos NO se editan ni se borran; una corrección es un evento nuevo que la explica.
- Los pagos registran medio, monto, número de operación y quién los verificó.

Razón: el cliente y la empresa necesitan saber dónde estuvo cada paquete y quién lo tocó.

### V. Simplicidad

- Un solo Worker sirve la API JSON y los archivos estáticos.
- El acceso a datos es SQL directo con consultas preparadas (`prepare().bind()`); no hay ORM.
- El frontend es HTML, CSS y JavaScript sin framework, construido a partir del prototipo
  aprobado. Toda dependencia nueva MUST justificarse en el plan.

### VI. Pruebas de dominio antes de desplegar

- Las reglas de dominio (cálculo de tarifas, transiciones de estado, permisos por rol,
  enmascarado de datos) MUST tener pruebas automatizadas.
- `npm test` MUST pasar antes de cada `wrangler deploy`.

## Restricciones técnicas

- Plataforma: Cloudflare Workers (TypeScript), Static Assets, D1 (SQLite), R2.
- Las migraciones de D1 viven en `migrations/` y se aplican con `wrangler d1 migrations`.
- Los secretos (por ejemplo la contraseña inicial del administrador) van en `wrangler secret`,
  nunca en el repositorio.
- Idioma de la interfaz, mensajes y documentos: español de Perú. Moneda: soles (S/), con dos
  decimales y montos guardados en céntimos enteros.
- Accesibilidad básica: contraste AA, foco visible, navegación con teclado y respeto de
  `prefers-reduced-motion`.

## Flujo de desarrollo

- Orden: prototipo aprobado → especificación → plan → tareas → implementación.
- El prototipo visual vive en `prototype/` y NO se sube al repositorio.
- Antes de desplegar: `npm test`, revisión de tipos y prueba local con `wrangler dev`.

## Governance

- Esta constitución prevalece sobre cualquier otra práctica del proyecto.
- Toda enmienda se documenta en este archivo con su versión y fecha. Versionado semántico:
  MAJOR al quitar o redefinir un principio, MINOR al agregar uno o ampliarlo, PATCH en
  aclaraciones.
- Cada plan MUST incluir una verificación contra estos principios; toda excepción se
  justifica por escrito en el plan.

**Version**: 1.1.0 | **Ratified**: 2026-12-07 | **Last Amended**: 2026-12-07
