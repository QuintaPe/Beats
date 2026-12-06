# 06 — Seguridad

## Autenticación

- **Sesiones opacas en servidor** (no JWT): token aleatorio de 32 bytes en cookie `httpOnly; Secure; SameSite=Lax`,
  solo su hash SHA-256 se guarda en `sessions`. Revocables al instante (logout, cambio de contraseña, bloqueo). ADR-0002.
- Caducidad: 30 días deslizantes para clientes; 12 h para admins.
- **Contraseñas:** `crypto.scrypt` (N=2^15, r=8, p=1, sal de 16 bytes), comparación con `timingSafeEqual`.
  Política: mínimo 10 caracteres; se rechazan las más comunes y las de un solo carácter repetido.
  En el login se verifica un hash ficticio cuando el correo no existe, para que el tiempo de respuesta no lo delate.
- **Recuperación:** token de un solo uso, 30 min, almacenado como hash; al usarlo se invalidan todas las sesiones.
  La respuesta de "olvidé mi contraseña" es idéntica exista o no el email (sin enumeración de usuarios).
- **Login:** rate limit por IP y por email, retardo progresivo tras fallos.
- **Admin:** se crea con un script CLI (`npm run create-admin`), nunca desde el registro público.

## Autorización

- Middleware `requireAuth` y `requireRole('admin')` en **todas** las rutas `/admin/*` (a nivel de router).
- Comprobación de propiedad en cada recurso del cliente (`WHERE user_id = ?` en la consulta, no después).
- El frontend oculta lo que no corresponde, pero eso es solo UX.

## CSRF

Cookie `SameSite=Lax` + verificación de cabecera `Origin` contra la lista blanca en métodos que modifican estado
+ cabecera personalizada obligatoria (`X-Requested-With`) que impide formularios cruzados. El webhook queda excluido
(se autentica por firma).

## Validación y sanitización

- Zod en todas las entradas (`params`, `query`, `body`) con `.strict()` (rechaza campos extra) y límites de longitud.
- SQL siempre parametrizado; los nombres de columna de ordenación salen de un mapa cerrado, nunca de la entrada.
- `LIKE` con escape de `%` y `_`.
- Salida: React escapa por defecto; no se usa `dangerouslySetInnerHTML` salvo para markdown renderizado con lista
  blanca. Las plantillas de correo escapan todas las variables.
- Límite de tamaño del cuerpo JSON (100 kB).

## Cabeceras y transporte

`helmet` (CSP estricta en la web, `HSTS`, `X-Content-Type-Options`, `Referrer-Policy`), CORS con lista blanca de
orígenes y `credentials: true`, `trust proxy` configurado según el hosting para que el rate limit use la IP real.

## Rate limiting

| Ámbito | Límite orientativo |
|---|---|
| Global API | 300 req / 5 min / IP |
| Login | 10 / 15 min / IP + 5 intentos fallidos / 15 min / correo |
| Registro | 5 / hora / IP |
| Recuperación, restablecimiento y verificación | 5 / hora / IP |
| Contacto | 3 / hora / IP + honeypot |
| Reproducciones | 1 / beat / IP / 10 min (el exceso se ignora sin error) |
| Panel de administración | 600 / 5 min / IP |
| Descargas | 30 / hora / IP |

En memoria para una sola instancia; si se escala a varias, almacén compartido (documentado como evolución).

## Archivos

- Originales en bucket privado; solo URLs firmadas de 5 min tras verificar licencia.
- Subidas: URL prefirmada con `Content-Type` y tamaño máximo fijados; tras la subida se verifica con `HEAD`
  (tamaño y tipo) antes de marcar el asset como `ready`. Claves de objeto generadas por el servidor (UUID), nunca
  el nombre del archivo del usuario.
- Previews: versión degradada/con *voice tag*; no permiten reconstruir el original.

## Pagos

- Webhook con verificación de firma (`Stripe-Signature`, tolerancia de 5 min contra *replay*) sobre el cuerpo *raw*;
  montado antes de `express.json()` y fuera del router con CSRF y sesión. Firma ausente o inválida → 400.
- Solo el webhook concede licencias; la redirección de éxito del navegador no tiene efecto.
- Importes calculados en servidor; al recibir el pago se revalidan importe, moneda, disponibilidad y licencias ya
  compradas. Si algo no cuadra: `needs_review` + reembolso automático + alerta, nunca una entrega incorrecta.
- Idempotencia en las tres direcciones (navegador → API, API → Stripe, Stripe → API); ver [05](05-compras-y-licencias.md).
- Claves de la pasarela solo en el backend; el frontend no necesita ninguna (redirección a Checkout).
- Acceso a pedidos y licencias siempre filtrado por el usuario de la sesión; uno ajeno responde 404 (no revela que existe).
- Enlaces de descarga del correo: token HMAC (subclave `download` de `APP_SECRET`) que fija licencia, tipo de archivo y
  caducidad; no se puede alterar ninguna parte. Rotar `APP_SECRET` invalida los enlaces enviados (las descargas desde la
  cuenta siguen funcionando).
- Una licencia anulada (reembolso o disputa) bloquea al instante las descargas, por sesión y por enlace.

## Secretos y configuración

- `.env` fuera del control de versiones; `.env.example` documentado.
- `config/env.ts` valida todas las variables con Zod al arrancar: si falta una, el proceso no arranca.
- Ningún secreto en el bundle del frontend (solo variables `VITE_*` públicas).

## Registro de errores

- `pino` con `requestId` por petición (cabecera `X-Request-Id`, también incluida en las respuestas de error); en
  producción JSON a stdout (lo recoge el hosting). Los logs de petición solo incluyen método, URL, estado, duración y
  `userId`: nunca cabeceras, cookies ni cuerpos.
- Se registran: errores 5xx con stack, fallos de webhook, fallos de correo, reservas en conflicto, intentos de acceso
  no autorizado a `/admin` y descargas denegadas.
- Se redactan campos sensibles (`password`, `token`, `authorization`, `cookie`).
- `audit_log` para acciones de administración.
