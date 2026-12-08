# Quickstart: NetPack

## Desarrollo local

```powershell
npm install
npm test
npx wrangler d1 migrations apply netpack --local
npx wrangler dev
```

La primera vez crea `.dev.vars` (no se sube al repositorio) con la contraseña inicial de la cuenta
`admin`:

```text
ADMIN_INITIAL_PASSWORD=una-clave-solo-para-local
```

Abre http://127.0.0.1:8787, entra como `admin` con esa clave y cámbiala. Desde Administración,
Usuarios, crea el personal de atención (con su agencia) y los choferes (con su vehículo).

## Despliegue en Cloudflare (plan gratuito)

1. `npx wrangler login` (abre el navegador para autorizar la cuenta).
2. `npx wrangler d1 create netpack` y copia el `database_id` en `wrangler.jsonc`.
3. `npx wrangler secret put ADMIN_INITIAL_PASSWORD` y escribe la contraseña inicial del admin.
4. `npm run deploy` (corre las pruebas, aplica las migraciones en D1 y publica el Worker).

La URL queda en `https://netpack.<tu-subdominio>.workers.dev`.

## Operación

- Contraseña olvidada: Administración, Usuarios, Contraseña. Asigna una temporal; se cambia al ingresar.
- Cambio de precios: Administración, Tarifas y rutas, Cambiar precio. Rige desde ese momento.
- QR de cobro de cada agencia: Administración, Agencias, Editar, QR de cobro.
- Una agencia nueva necesita una ruta que la incluya y tarifas desde y hacia ella.
