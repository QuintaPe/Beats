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
│   │           ├── payments/    # webhook de Stripe y procesamiento de eventos (ADR-0010)
│   │           ├── orders/
│   │           ├── downloads/   # descargas protegidas, enlaces firmados, contrato PDF
│   │           ├── contact/
│   │           └── admin/       # estadísticas del panel
│   └── web/                     # @beats/web  (detalle en 11-frontend.md)
│       ├── index.html
│       ├── public/              # favicon (robots.txt se genera en el build)
│       └── src/
│           ├── main.tsx
│           ├── app/             # router, queryClient, error de ruta, layouts (Public, Admin)
│           ├── styles/          # tokens.css, global.css
│           ├── components/      # UI reutilizable: Button, Form, Feedback, Dialog, Toast, Pagination, Page, Icon
│           ├── features/
│           │   ├── player/      # PlayerProvider, PlayerBar, PlayButton, Waveform
│           │   ├── catalog/     # consultas, BeatRow/BeatList, BeatCard/BeatGrid
│           │   ├── beat/        # LicenseCard
│           │   ├── cart/        # carrito (localStorage), AddToCart, presupuesto y pedidos
│           │   ├── orders/      # estado de pedidos, licencias e historial de la cuenta
│           │   ├── auth/        # sesión y guards
│           │   ├── site/        # ajustes públicos del sitio
│           │   └── admin/       # consultas del panel, subidas, formularios
│           ├── lib/             # api (fetch tipado), format, useForm, seo
│           └── pages/           # componentes de ruta (lazy): públicas, auth/, admin/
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
| `@fontsource-variable/space-grotesk`, `@fontsource-variable/jetbrains-mono` | Fuentes autoalojadas (sin peticiones a terceros) |
| `vite`, `@vitejs/plugin-react`, `typescript`, `vitest`, `jsdom`, `@testing-library/react` (dev) | Build y pruebas |

Sin librería de UI ni de formularios: componentes propios con CSS Modules. Metadatos SEO con el soporte nativo de
React 19 para `<title>`/`<meta>` dentro de componentes.

## 4. Estilos y sistema de diseño

- **CSS Modules + tokens en CSS custom properties** (`tokens.css`): colores, tipografía, espaciado, radios, sombras,
  duraciones. Sin Tailwind ni CSS-in-JS: cero runtime, estilos encapsulados, fácil de mantener. (ADR-0004)
- **Estética (ADR-0015):** panel de estudio: negro con matiz verde, paneles separados por líneas finas y **un único
  color de acento**, el verde de MPR Beats, que funciona como un LED para estado activo/reproducción/CTA. Texto en
  blanco roto con escala de grises.
- **Tipografía:** Archivo (condensada en titulares y rótulos) para la UI + IBM Plex Mono para datos técnicos (BPM,
  tonalidad, tiempos), lo que da el aire de "equipo de estudio". Fuentes autoalojadas (woff2, `font-display: swap`).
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

Decidido (D-19, ADR-0009): metadatos por ruta con React 19, JSON-LD en las fichas, `robots.txt` en el build y
`sitemap.xml` servido por la API. Para rastreadores y redes sociales, un middleware en el edge inyecta en el HTML
inicial los metadatos de cada ruta, con los mismos textos que la app ([ADR-0012](adr/0012-metadatos-seo-en-el-edge.md)).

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

## 8. Despliegue (decidido en la Fase 5; guía en [12](12-despliegue.md))

| Pieza | Opción |
|---|---|
| Frontend | **Vercel**: SPA estática + Routing Middleware (metadatos SEO, 404 reales, CSP) — D-32, ADR-0012 |
| API | **VPS propio** con Node 22+, ffmpeg, PM2 y Nginx + Certbot (HTTPS) — D-29, ADR-0011 |
| BD | Turso |
| Archivos | Cloudflare R2 |
| Correo | Proveedor SMTP transaccional (Brevo, Postmark, Amazon SES, Resend SMTP…) |

Requisito: servir web y API bajo el mismo dominio raíz (`tudominio.com` y `api.tudominio.com`) para que la cookie
de sesión sea *same-site* y funcione con `SameSite=Lax`.
