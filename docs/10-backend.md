# 10 — Guía del backend (`apps/api`)

Estado: **Fase 2 completada** (2026-12-06). Checkout, pagos, emisión de licencias y descargas son de la Fase 4
(el esquema de BD ya los contempla).

## 1. Puesta en marcha en local

Requisitos: Node ≥ 22, ffmpeg en el `PATH`, y un SMTP de desarrollo (recomendado [Mailpit](https://mailpit.axllent.org/):
SMTP en `localhost:1025`, bandeja web en `http://localhost:8025`).

```bash
npm install                                  # en la raíz (workspaces)
cp apps/api/.env.example apps/api/.env       # y rellenar APP_SECRET, S3_*, etc.
mkdir -p apps/api/data                       # si usas TURSO_DATABASE_URL=file:./data/dev.db
npm run db:migrate                           # aplica migraciones
npm run create-admin -- --email tu@correo.com --name "Tu Nombre"
npm run dev:api                              # http://localhost:4000  (logs legibles con pino-pretty)
```

Para almacenamiento en local hay dos opciones: un bucket de desarrollo en R2, o MinIO
(`S3_ENDPOINT=http://localhost:9000`, `S3_FORCE_PATH_STYLE=true`). Los buckets deben permitir CORS `PUT` desde el
origen del frontend para las subidas directas del panel.

| Script (raíz) | Qué hace |
|---|---|
| `npm run dev:api` | Compila `@beats/shared` y arranca la API en modo watch |
| `npm run build` | Compila `shared` y la API a `apps/api/dist` |
| `npm test` | Pruebas (Vitest + Supertest) de todos los paquetes |
| `npm run typecheck` | Comprobación de tipos de todos los paquetes |
| `npm run db:migrate` | Migraciones pendientes (usa `apps/api/.env`) |
| `npm run create-admin -- --email … --name …` | Crea/promueve un administrador (pide la contraseña sin mostrarla, o `ADMIN_PASSWORD`) |

El servidor **se niega a arrancar** si hay migraciones pendientes o falta alguna variable de entorno, con un mensaje
que indica cuál.

## 2. Estructura

```
apps/api/
├── migrations/                 0001_init.sql · 0002_default_catalog_config.sql
├── src/
│   ├── app.ts                  Ensambla Express (middlewares, routers, errores). Sin listen → testable
│   ├── server.ts               Arranque: config, BD, servicios, jobs, cierre ordenado (SIGTERM)
│   ├── context.ts              AppContext: dependencias inyectadas (config, db, logger, storage, mailer, audio)
│   ├── config/env.ts           Variables de entorno validadas con Zod → objeto Config tipado
│   ├── db/                     client.ts (Executor, tx, helpers) · migrator.ts
│   ├── lib/                    errors, crypto (uuidv7, tokens, HMAC), password (scrypt), audit, slug, time…
│   ├── middleware/             auth (sesión/roles/cookies), csrf, rateLimit, errorHandler
│   ├── services/               storage (S3/R2), mailer (cola), audio (ffmpeg), brand
│   ├── emails/                 layout.ts (maquetación) · templates.ts (catálogo tipado de correos)
│   ├── jobs/scheduler.ts       Tareas periódicas en proceso
│   ├── modules/
│   │   ├── auth/               registro, login, sesiones, recuperación, verificación, cuenta
│   │   ├── beats/              gestión de beats (repository · service · routes) + previews
│   │   ├── catalog/            catálogo público, detalle, reproducciones
│   │   ├── licenses/           tipos de licencia
│   │   ├── taxonomy/           géneros y etiquetas
│   │   ├── uploads/            subidas prefirmadas y limpieza
│   │   ├── contact/            formulario y bandeja de mensajes
│   │   ├── settings/           ajustes del sitio y voice tag
│   │   └── admin/              usuarios, registro de correos, estadísticas
│   └── scripts/                migrate.ts · create-admin.ts
└── test/                       helpers.ts (dobles de S3 y SMTP) + *.test.ts
```

### Capas

- **Rutas** (`*.routes.ts` o el router del módulo): capa HTTP. Validan la entrada con los esquemas Zod de
  `@beats/shared` (`parse(schema, req.body)`), llaman al servicio y dan forma a la respuesta.
- **Servicios** (`*.service.ts`): reglas de negocio y transacciones. No conocen Express.
- **Repositorios** (`*.repository.ts`): SQL parametrizado. Reciben un `Executor` (cliente o transacción abierta),
  así la misma función sirve dentro y fuera de una transacción.
- Los módulos pequeños (taxonomía, contacto, ajustes) agrupan las tres capas en un archivo: separarlas no aportaría nada.

## 3. Convenciones

| Tema | Convención |
|---|---|
| Errores | Lanzar `AppError` (o `notFound`, `conflict`…) con un `code` estable. Express 5 propaga los errores async al manejador central |
| Validación | Siempre con esquemas de `@beats/shared`; los objetos de entrada son `strictObject` (campos extra → 400) |
| SQL | Solo parámetros `?`. Las columnas de ordenación salen de mapas cerrados (`ORDER` en catálogo). `LIKE` con `escapeLike` |
| Transacciones | `db.tx(async (tx) => …)`; todo lo que deba ser atómico usa `tx` como `Executor` |
| Auditoría | Toda escritura del panel llama a `audit(tx, …)` dentro de la misma transacción |
| IDs | `uuidv7()`; nunca autoincrementales expuestos |
| Fechas | ISO-8601 UTC (`nowIso()`) |
| Dinero | Céntimos enteros |
| Archivos | Nunca atraviesan Express; claves de objeto generadas por el servidor |

### Cómo añadir…

- **Una migración:** crear `migrations/000N_descripcion.sql` (nunca editar una ya aplicada: el runner lo detecta por
  checksum y aborta). Ejecutar `npm run db:migrate`.
- **Un correo:** declarar sus datos en `EmailTemplates` y su render en `templates` (`src/emails/templates.ts`).
  Enviar con `ctx.mailer.queue('nombre', destinatario, datos)`: el compilador comprueba que los datos encajan.
- **Un endpoint de admin:** montarlo bajo el router `admin` de `app.ts`; hereda `requireAuth` + `requireRole('admin')`.

## 4. Piezas clave

### Sesiones (ADR-0002)
Cookie `bt_session` httpOnly, `SameSite=Lax`, `Secure` en producción. En BD solo el SHA-256 del token.
Caducidad deslizante: 30 días (clientes) / 12 h (admins), renovada como mucho cada 5 minutos para no escribir en cada
petición. Cambiar o restablecer la contraseña cierra las demás sesiones.

### Cola de correo (ADR-0008)
`mailer.queue()` inserta en `email_log` y envía en segundo plano. Fallos → reintentos a 1, 5, 15 y 60 min; tras 5
intentos queda `failed` y el admin puede reenviarlo (`POST /admin/emails/:id/retry`). Cada envío "reclama" su fila con
un `UPDATE` condicional, así dos procesos nunca envían el mismo correo. El contenido se borra al enviarse.

### Previews (ADR-0007, decisión D-05)
1. El admin sube el voice tag una vez (`PUT /admin/settings/voice-tag`) y los originales de cada beat.
2. `POST /admin/beats/:id/preview` (opciones: `startSeconds`, `durationSeconds` o `null` para el beat completo,
   `tagIntervalSeconds`) marca `preview_status = processing` y responde 202.
3. Un trabajador en proceso (una preview a la vez) descarga el WAV (o MP3) y el tag del bucket privado, genera con
   ffmpeg un MP3 128 kbps con el tag cada N segundos, calcula la duración del original y la forma de onda (200 picos)
   de la preview, la sube al bucket público y sustituye la anterior.
4. Si falla, `preview_status = failed` con el motivo visible en el panel. Si el servidor se reinicia a mitad, al
   arrancar se marcan como fallidas para reintentarlas.

Si se cambia el audio original, la preview **no** se regenera sola: el panel debe ofrecer "Regenerar preview".

### Reglas de publicación
Un beat solo puede publicarse con: portada, preview lista, al menos una licencia activa y habilitada, y todos los
archivos que exigen sus licencias (p. ej. Premium → MP3 + WAV). Mientras está publicado, se rechazan los cambios que
romperían estas reglas (quitar un archivo necesario, deshabilitar todas las licencias). `GET /admin/beats/:id`
devuelve `publishProblems` para mostrarlos en el panel.

### Borrado frente a archivado
- **Eliminar** solo si el beat nunca se vendió; borra también sus archivos del almacenamiento.
- **Archivar** lo retira del catálogo conservando historial y descargas de los compradores.
- Las licencias en uso no se borran: se desactivan. La exclusividad de una licencia ya vendida no puede cambiarse.

### Tareas periódicas (`server.ts`)
| Tarea | Frecuencia |
|---|---|
| Reintentos de correo | 30 s |
| Limpieza de sesiones y tokens caducados | 1 h |
| Limpieza de subidas abandonadas (> 24 h en `pending`) | 6 h |

## 5. Pruebas

`npm test` ejecuta 59 pruebas contra una base libSQL real en archivo temporal (con las migraciones reales), un doble de
S3 en memoria y un transporte SMTP que captura los mensajes. La generación de previews usa **ffmpeg real** (se omite si
no está instalado).

| Archivo | Cubre |
|---|---|
| `unit.test.ts` | uuidv7, scrypt, slugs, configuración, escape de plantillas de correo, migraciones (checksum, rollback) |
| `auth.test.ts` | Registro, login, logout, verificación, recuperación (un solo uso, último token), cambio de contraseña, RBAC, CSRF, CORS, formato de errores, helmet, rate limit |
| `beats.test.ts` | Subidas (validación, buckets, verificación), CRUD de beats, reglas de publicación, pipeline de preview, catálogo (filtros, orden, escape), reproducciones, precios por beat, licencias desactivadas, exclusiva vendida, archivado y borrado |
| `contact.test.ts` | Contacto (avisos, Reply-To, honeypot, validación), bandeja de mensajes, cola de correo (backoff, fallos, reenvío, sin duplicados), ajustes del sitio |

## 6. Pendiente para la Fase 4

- Módulos `checkout`, `payments` (webhook de Stripe montado antes de `express.json()` en `app.ts`), `orders`, `downloads`.
- Job de liberación de reservas caducadas y `POST /admin/beats/:id/release-reservation`.
- Endpoints de ventas en el panel (`/admin/orders`).
- Variables `STRIPE_SECRET_KEY` y `STRIPE_WEBHOOK_SECRET` en `config/env.ts`.
