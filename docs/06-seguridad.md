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
- Salida: React escapa por defecto. `dangerouslySetInnerHTML` solo se usa para el JSON-LD de los metadatos, con `<`
  escapado como `\u003c` (un texto con `</script>` no puede cerrar la etiqueta; probado). Las plantillas de correo y el
  HTML que genera el edge escapan todas las variables.
- Límite de tamaño del cuerpo JSON (100 kB).

## Cabeceras y transporte

- **API:** `helmet` (CSP restrictiva para respuestas JSON, `HSTS`, `X-Content-Type-Options`, `Referrer-Policy`), CORS
  con lista blanca de orígenes y `credentials: true`. Escucha solo en `127.0.0.1` detrás de Nginx (HTTPS con Certbot,
  límite de 1 MB por petición) con `TRUST_PROXY=1` para que el rate limit use la IP real.
- **Web:** el middleware de Vercel añade a cada página CSP (`script-src 'self'`, sin `eval`; orígenes de imágenes,
  audio y conexiones limitados a la API, el CDN y los buckets de subida; `frame-ancestors 'none'`, `object-src 'none'`; `frame-src blob:` solo para la vista previa del contrato PDF),
  `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy` y `Cross-Origin-Opener-Policy`; `vercel.json` añade
  HSTS. La misma CSP se aplica en los E2E: una violación hace fallar las pruebas.
- Los *sourcemaps* no se publican en producción.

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
- Sin bucket público (ADR-0013), portadas y previews comparten bucket con los originales y salen por `/media`, que solo
  firma claves registradas como públicas en `media_assets`: adivinar la clave de un original da 404 (probado).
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

## Revisión de la Fase 5

Revisión de esta lista contra el código (2026-12-06). Hallazgos y cambios:

| Punto | Resultado |
|---|---|
| Autorización del panel | ✅ `requireAuth` + `requireRole('admin')` a nivel del router `/admin`; E2E: un cliente recibe 403 en la API del panel |
| SQL | ✅ Todo parametrizado; las únicas interpolaciones son constantes del código (columnas de ordenación de un mapa cerrado, nombres de tabla) |
| Errores | ✅ Un 500 nunca expone el mensaje interno (mensaje genérico + `requestId`) |
| Cookies | ✅ `httpOnly`, `Secure` en producción, `SameSite=Lax` |
| Secretos en el bundle | ✅ Ninguno (búsqueda de `sk_`, `whsec_`, `APP_SECRET`… en `dist`) |
| Dependencias | ✅ `npm audit`: 0 vulnerabilidades |
| Límites de peticiones | ✅ `RATE_LIMIT=off` (solo para E2E) se rechaza en producción al validar la configuración |
| Redirección tras el login (`?next=`) | 🔧 Aceptaba `/\evil.com`, que los navegadores tratan como `//evil.com`. React Router no llega a salir del sitio, pero ahora se rechazan `\` y caracteres de control (pruebas en `safeNext.test.ts`) |
| Cabeceras de la web | 🔧 No había CSP (sin hosting definido). Ahora la envía el middleware de Vercel y se prueba en los E2E; detectó que Vite incrusta fuentes como `data:` (`font-src 'self' data:`) |
| Exposición de la API | 🔧 Escuchaba en todas las interfaces: nueva variable `HOST` (`127.0.0.1` en el VPS) además del cortafuegos |
| *Sourcemaps* | 🔧 Se publicaban; ahora solo con `VITE_SOURCEMAP=true` |
| Proceso de la API | ✅ PM2 con el usuario `deploy` (sin root), como el resto de apps del VPS; secretos en `apps/api/.env` con permisos 600 ([ADR-0011](adr/0011-despliegue-vps-pm2-nginx.md)) |

