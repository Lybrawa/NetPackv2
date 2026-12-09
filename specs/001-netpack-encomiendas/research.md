# Research: NetPack

## Hosting y datos

- **Decision**: Worker con Static Assets y D1.
- **Rationale**: un solo despliegue, gratis, sin CORS; D1 cubre 500 guías/día con holgura
  (≈ 15 escrituras por guía en todo su ciclo → 7 500 escrituras/día de 100 000).
- **Alternatives**: Pages + Functions (mismo costo, dos piezas); R2 para fotos (pide medio de pago).

## Contraseñas

- **Decision**: PBKDF2-SHA-256, 100 000 iteraciones, sal aleatoria de 16 bytes, comparación en
  tiempo constante. Sesión con token aleatorio de 32 bytes; en D1 se guarda solo su SHA-256.
- **Rationale**: WebCrypto nativo en Workers, sin dependencias. 100 000 es el máximo que admite
  Workers. El inicio de sesión es raro, así que su costo de CPU no compromete el plan.
- **Alternatives**: bcrypt/argon2 en WASM (dependencias y CPU mayores).

## Correlativo de guías

- **Decision**: tabla `counters(year, last)` con
  `INSERT … ON CONFLICT(year) DO UPDATE SET last = last + 1 RETURNING last`.
- **Rationale**: una sola sentencia atómica en D1; nunca repite códigos aunque dos ventanillas
  registren a la vez; reinicia por año.

## QR y escaneo

- **Decision**: QR generado en el navegador con qrcode-generator; escaneo con `BarcodeDetector`
  cuando existe (Chrome/Android) y siempre con campo de texto (los lectores USB escriben ahí).
- **Rationale**: sin servidor de imágenes ni dependencias del Worker.

## Fotos

- **Decision**: el navegador reduce la foto a 1280 px de lado y JPEG 0.72; si pasa de 300 KB baja la
  calidad hasta 0.4 y si aún excede la rechaza. El Worker la guarda en R2 (`netpack-media`) y D1
  solo guarda la ruta `/media/<carpeta>/<uuid>.<ext>`. Enmienda 1.1.0: antes se guardaba como data URL en D1.
- **Rationale**: la base queda liviana y las fotos privadas se sirven solo con sesión; R2 gratis cubre 10 GB.

## Horas

- **Decision**: se guarda ISO UTC; el "hoy" de los tableros se calcula en America/Lima (UTC−5, sin
  horario de verano) en `domain/time.js`.
