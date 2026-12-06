# 02 — Arquitectura

## 1. Visión general

```
┌──────────────────────┐      HTTPS/JSON       ┌───────────────────────────┐
│  Frontend (SPA)      │ ───────────────────▶  │  API (Express + TS)       │
│  React + Vite        │ ◀───────────────────  │  módulos por funcionalidad│
│  CDN / hosting est.  │   cookie de sesión    └────┬──────┬──────┬────────┘
└─────────┬────────────┘   httpOnly                 │      │      │
          │                                         │      │      │ SMTP
          │ <audio>/<img> (URL pública o firmada)   │      │      ▼
          ▼                                         │      │   Nodemailer
┌──────────────────────┐   URLs prefirmadas         │      │
│ Almacenamiento S3    │ ◀──────────────────────────┘      │
│  bucket público:     │   (subida admin / descarga)       │ SQL parametrizado
│   portadas, previews │                                   ▼
│  bucket privado:     │                          ┌─────────────────┐
│   originales         │                          │ Turso (libSQL)  │
└──────────────────────┘                          └─────────────────┘
                     ▲
                     │ webhooks firmados
              ┌──────┴──────┐
              │  Pasarela   │  (Stripe)
              └─────────────┘
```

Principios:

- **Frontend y backend totalmente separados** (despliegue independiente). Comparten solo un paquete de tipos/esquemas.
- **El backend es la única fuente de verdad** para precios, disponibilidad, permisos y entrega de archivos.
- **Los pagos se confirman por webhook**, nunca por la redirección del navegador.
- **Los binarios no tocan la base de datos**: Turso solo guarda metadatos y claves de objeto.
- **Los archivos grandes no atraviesan Express**: subida y descarga con URLs prefirmadas directas al almacenamiento.

## 2. Monorepo (npm workspaces)

Sin herramientas extra (ni Turborepo ni Nx): `npm workspaces` es suficiente.

```
beats/
├── package.json                 # workspaces + scripts raíz
├── tsconfig.base.json
├── .env.example                 # (por app) nunca se suben .env reales
├── docs/                        # esta documentación + ADR
├── packages/
│   └── shared/                  # @beats/shared
│       └── src/
│           ├── schemas/         # Zod: auth, beats, licenses, orders, contact…
│           ├── constants/       # tonalidades, tipos de archivo, estados
│           └── types/           # tipos derivados (z.infer) y DTOs de la API
├── apps/
│   ├── api/                     # @beats/api
│   │   ├── migrations/          # 0001_init.sql, 0002_….sql (versionadas, inmutables)
│   │   └── src/
│   │       ├── scripts/         # migrate.ts, create-admin.ts
│   │       ├── app.ts           # construcción de la app Express (testable)
│   │       ├── server.ts        # arranque
│   │       ├── config/          # env.ts (validado con Zod al arrancar)
│   │       ├── db/              # cliente libSQL, helpers de transacción, runner de migraciones
│   │       ├── lib/             # logger, errores (AppError), crypto, paginación
│   │       ├── middleware/      # auth, requireRole, validate, rateLimit, errorHandler, requestId
│   │       ├── services/        # integraciones: storage, mailer, payments, audio (si se generan previews)
│   │       ├── emails/          # layout.ts + plantillas (welcome, reset, order, delivery, contact, admin-sale)
│   │       ├── jobs/            # tareas periódicas: liberar reservas caducadas, reintentos de correo
│   │       └── modules/
│   │           ├── auth/        # routes.ts · controller.ts · service.ts · repository.ts
│   │           ├── users/
│   │           ├── beats/
│   │           ├── catalog/     # (lectura pública optimizada de beats)
│   │           ├── genres/
│   │           ├── tags/
│   │           ├── licenses/
│   │           ├── uploads/
│   │           ├── checkout/    # carrito → pedido → sesión de pago
│   │           ├── payments/    # webhooks
│   │           ├── orders/
│   │           ├── downloads/
│   │           ├── contact/
│   │           └── admin/       # estadísticas del panel
│   └── web/                     # @beats/web
│       ├── index.html
│       ├── public/              # favicon, robots.txt
│       └── src/
│           ├── main.tsx
│           ├── app/             # router, providers, layouts (Public, Account, Admin)
│           ├── styles/          # tokens.css, reset.css, global.css
│           ├── components/      # UI reutilizable: Button, Input, Badge, Modal, Skeleton, Toast…
│           ├── features/
│           │   ├── player/      # PlayerProvider, PlayerBar, usePlayer
│           │   ├── catalog/     # BeatCard, BeatRow, Filters, useCatalogQuery
│           │   ├── beat/        # página del beat, LicensePicker
│           │   ├── cart/        # CartProvider (localStorage), CartDrawer
│           │   ├── auth/
│           │   ├── account/
│           │   ├── contact/
│           │   └── admin/       # beats, licenses, sales, messages, genres/tags
│           ├── lib/             # apiClient (fetch tipado), formatters, seo
│           └── pages/           # componentes de ruta (lazy)
```

### Capas del backend (por módulo)

`routes` (HTTP: valida con Zod, llama al servicio, responde) → `service` (reglas de negocio, transacciones)
→ `repository` (SQL parametrizado). Los servicios no conocen Express; los repositorios no conocen reglas de negocio.
En la implementación, la capa de controlador se fusionó con las rutas (no añadía nada) y los módulos pequeños
agrupan las tres capas en un archivo. Estructura real y convenciones: [10-backend.md](10-backend.md).

## 3. Dependencias previstas

Criterio: solo lo que aporte seguridad o ahorre mucho código propenso a errores.

**API**

| Paquete | Motivo |
|---|---|
| `express` | Requisito |
| `@libsql/client` | Cliente oficial de Turso |
| `zod` | Validación (compartida con el frontend) |
| `helmet` | Cabeceras de seguridad |
| `cors` | CORS estricto con lista blanca |
| `cookie-parser` | Cookie de sesión httpOnly |
| `express-rate-limit` | Rate limiting |
| `nodemailer` | Requisito |
| `pino` (+ `pino-http`) | Logs estructurados |
| `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner` | R2/S3 y URLs firmadas |
| `stripe` | Pasarela (si se confirma) |
| `tsx` (dev), `typescript`, `vitest`, `supertest` (dev) | Desarrollo y pruebas |

Contraseñas con `crypto.scrypt` nativo de Node (sin dependencia nativa como bcrypt/argon2). Migraciones con un runner
propio de ~60 líneas (sin ORM). Ver ADR-0003.

**Web**

| Paquete | Motivo |
|---|---|
| `react`, `react-dom`, `react-router` | Requisito / enrutado |
| `@tanstack/react-query` | Caché, estados de carga/error y reintentos sin código ad hoc |
| `zod` (vía `@beats/shared`) | Validación de formularios con los mismos esquemas |
| `vite`, `typescript`, `vitest`, `@testing-library/react` (dev) | Build y pruebas |

Sin librería de UI ni de formularios: componentes propios con CSS Modules. Metadatos SEO con el soporte nativo de
React 19 para `<title>`/`<meta>` dentro de componentes.

## 4. Estilos y sistema de diseño

- **CSS Modules + tokens en CSS custom properties** (`tokens.css`): colores, tipografía, espaciado, radios, sombras,
  duraciones. Sin Tailwind ni CSS-in-JS: cero runtime, estilos encapsulados, fácil de mantener. (ADR-0004)
- **Estética:** fondo casi negro cálido, superficies en grises con ligera elevación, **un único color de acento**
  (p. ej. ámbar tipo LED de mesa de mezclas) para estado activo/reproducción/CTA. Texto en blanco roto con escala de grises.
- **Tipografía:** una sans geométrica para UI + una mono para datos técnicos (BPM, tonalidad, tiempos), lo que da
  el aire de "equipo de estudio". Fuentes autoalojadas (woff2, `font-display: swap`).
- **Detalles de estudio, con moderación:** forma de onda en el reproductor, indicadores tipo vúmetro en el beat en
  reproducción, etiquetas técnicas en estilo "display".

## 5. Reproductor persistente

- `PlayerProvider` en el layout raíz con **un único `HTMLAudioElement`**; el router cambia el contenido pero no el layout,
  así que la reproducción no se corta.
- Estado: beat actual, cola, `isPlaying`, `currentTime`, `duration`, `volume` (persistido en `localStorage`).
- Cualquier `BeatCard` llama a `player.toggle(beat)`; el botón refleja el estado global.
- `src` del audio = URL de **preview** (nunca del original). Recuento de reproducciones: `POST /beats/:id/play`
  tras 10–15 s de escucha, con rate limit, para la ordenación por popularidad.
- Accesible: botones con `aria-label`, barra de progreso como `input[type=range]` con `aria-valuetext`, atajo de espacio.

## 6. SEO en una SPA

Una SPA pura indexa peor las páginas de beats. Opciones (decisión pendiente, ver 07):
1. **SPA + metadatos por ruta + sitemap dinámico** (simple; Google ejecuta JS, pero las previsualizaciones en redes sociales no).
2. **SPA + prerender de rutas públicas en el build/servidor** (recomendado si el SEO social es importante).
3. Migrar a SSR (más complejo; fuera de alcance salvo que se pida).

## 7. Almacenamiento de archivos

Dos buckets (o prefijos con políticas distintas) en almacenamiento S3-compatible (propuesta: Cloudflare R2, sin coste de salida):

| Bucket | Contenido | Acceso |
|---|---|---|
| `beats-public` | Portadas (varios tamaños), previews MP3 | Público vía CDN/dominio propio |
| `beats-private` | MP3/WAV/stems originales | Privado; solo URLs firmadas de 5 min emitidas por la API |

- **Subida:** el admin pide a la API una URL prefirmada `PUT` (tipo y tamaño validados), sube directo desde el navegador
  y confirma; la API verifica que el objeto existe (`HEAD`) y registra el `media_asset`.
- **Previews:** protegidas por ser un archivo distinto (calidad reducida + *voice tag*, opcionalmente recortadas).
  Pueden subirse manualmente o generarse en el servidor con `ffmpeg` (decisión pendiente).
- **Descarga:** `GET /api/downloads/...` verifica la licencia, registra la descarga y responde con redirección 302 a una URL
  firmada de corta duración con `Content-Disposition: attachment`.

## 8. Despliegue (propuesta, pendiente de confirmar)

| Pieza | Opción |
|---|---|
| Frontend | Cloudflare Pages / Netlify / Vercel (estático) |
| API | Render / Railway / Fly.io / VPS con Node 22+ (proceso persistente, necesario para jobs y webhooks) |
| BD | Turso |
| Archivos | Cloudflare R2 |
| Correo | Proveedor SMTP transaccional (Brevo, Postmark, Amazon SES, Resend SMTP…) |

Recomendación: servir web y API bajo el mismo dominio raíz (`tudominio.com` y `api.tudominio.com`) para que la cookie
de sesión sea *same-site* y funcione con `SameSite=Lax`.
