# Beats — Plataforma de venta de instrumentales

Web de **MPR Beats** (estudio en Palma de Mallorca): servicios musicales online y de estudio con contacto,
productos digitales (drumkits y plantillas vocales) y beats con licencias (incluida la exclusiva), con pagos reales,
descargas protegidas y panel de administración.

> **Estado actual:** fases 1–10 completadas: tienda de beats, servicios online y de estudio, productos digitales
> con pago y descarga, y portada de MPR Beats, desplegadas en producción (2026-12-08). PDF de entrega para el cliente
> en [docs/entrega/](docs/entrega/README.md) (`npm run docs:pdf`). Falta la puesta en marcha comercial
> ([docs/14 §Fase 11](docs/14-plan-servicios-y-productos.md)). Para ponerla en producción: [docs/12-despliegue.md](docs/12-despliegue.md).
> Plan y progreso en [docs/09-plan-de-fases.md](docs/09-plan-de-fases.md).

## Inicio rápido

Requisitos: Node ≥ 22, ffmpeg, un SMTP de desarrollo (p. ej. Mailpit) y una cuenta de Stripe en modo test con la
Stripe CLI ([docs/08 §Stripe](docs/08-servicios-externos.md#stripe)). Detalle en
[docs/10-backend.md](docs/10-backend.md) y [docs/11-frontend.md](docs/11-frontend.md).

```bash
npm install
cp apps/api/.env.example apps/api/.env     # rellenar APP_SECRET, S3_*, SMTP, STRIPE_*…
mkdir -p apps/api/data
npm run db:migrate
npm run create-admin -- --email tu@correo.com --name "Tu Nombre"
npm run dev:api                            # API → http://localhost:4000/health
npm run dev:web                            # Web → http://localhost:5173 (otra terminal)
stripe listen --forward-to localhost:4000/api/v1/payments/webhook/stripe   # webhooks en local
npm test                                   # 113 pruebas de API + 59 de web
```

## Estructura

```
packages/shared   Esquemas Zod, constantes y tipos compartidos por API y web
apps/api          API REST (Express + Turso)
apps/web          Frontend (React + Vite): web pública, área del cliente y panel
e2e/              Pruebas E2E (Playwright)
deploy/           Producción: configuración de Nginx de la API (PM2: ecosystem.config.cjs en la raíz)
docs/             Documentación y decisiones de arquitectura (docs/entrega/: PDF para el cliente)
```

## Stack

| Capa | Tecnología |
|---|---|
| Frontend | React + TypeScript + Vite, CSS Modules + design tokens (CSS custom properties) |
| Backend | Node.js + Express + TypeScript, API REST modular por funcionalidades |
| Base de datos | Turso (libSQL) con `@libsql/client`, migraciones SQL versionadas |
| Validación | Zod, esquemas compartidos entre frontend y backend |
| Correo | Nodemailer (SMTP por variables de entorno) + plantillas HTML |
| Archivos | Almacenamiento de objetos S3-compatible (propuesta: Cloudflare R2) |
| Pagos | Pasarela real con webhooks (propuesta: Stripe Checkout) |

## Documentación

| Documento | Contenido |
|---|---|
| [01 — Requisitos](docs/01-requisitos.md) | Análisis de requisitos y catálogo de funcionalidades |
| [02 — Arquitectura](docs/02-arquitectura.md) | Arquitectura, estructura de carpetas, dependencias |
| [03 — Base de datos](docs/03-base-de-datos.md) | Esquema relacional, índices, integridad, exclusividad |
| [04 — API](docs/04-api.md) | Referencia de endpoints (implementados y previstos) |
| [05 — Compras y licencias](docs/05-compras-y-licencias.md) | Flujo de compra, reservas, webhooks, descargas |
| [06 — Seguridad](docs/06-seguridad.md) | Autenticación, autorización, protección de archivos |
| [07 — Decisiones](docs/07-decisiones-pendientes.md) | Decisiones de producto y negocio tomadas |
| [08 — Servicios externos](docs/08-servicios-externos.md) | Servicios de terceros y variables de entorno |
| [09 — Plan de fases](docs/09-plan-de-fases.md) | Plan de trabajo por fases y progreso |
| [10 — Backend](docs/10-backend.md) | Guía del backend: puesta en marcha, estructura, convenciones, pruebas |
| [11 — Frontend](docs/11-frontend.md) | Guía del frontend: rutas, datos, reproductor, panel, SEO, pruebas |
| [12 — Despliegue](docs/12-despliegue.md) | Producción: Turso, R2, VPS (PM2 + Nginx), Stripe, Vercel, operación |
| [13 — Pruebas](docs/13-pruebas.md) | Unitarias, integración y E2E; `npm run ci` |
| [14 — Servicios y productos](docs/14-plan-servicios-y-productos.md) | Plan de reorientación por fases (6–11) |
| [ADR](docs/adr/) | Registro de decisiones arquitectónicas |

## Instalación y despliegue

Web en Vercel y API en el VPS con PM2 y Nginx: guía completa en [docs/12-despliegue.md](docs/12-despliegue.md)
([`ecosystem.config.cjs`](ecosystem.config.cjs) y [`deploy/`](deploy/)).

## Pruebas

```bash
npm test                                   # unitarias e integración (API + web)
npx playwright install chromium            # una vez
npm run ci                                 # typecheck + pruebas + build + E2E
```

Detalle en [docs/13-pruebas.md](docs/13-pruebas.md).
