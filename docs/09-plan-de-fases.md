# 09 — Plan de trabajo por fases

Cada fase termina con: código compilando sin errores de TypeScript, pruebas de la fase en verde y documentación actualizada.

## Fase 1 — Análisis y planificación ✅ (2026-12-06)
- [x] Análisis de requisitos ([01](01-requisitos.md))
- [x] Arquitectura y estructura de carpetas ([02](02-arquitectura.md))
- [x] Esquema de base de datos ([03](03-base-de-datos.md))
- [x] Diseño de la API ([04](04-api.md))
- [x] Diseño del flujo de compra y exclusividad ([05](05-compras-y-licencias.md))
- [x] Seguridad ([06](06-seguridad.md)) y servicios externos ([08](08-servicios-externos.md))
- [x] Decisiones cerradas ([07](07-decisiones-pendientes.md))

## Fase 2 — Backend ✅ (2026-12-06)
Detalle en [10-backend.md](10-backend.md).
- [x] Monorepo con npm workspaces, TypeScript estricto, paquete `@beats/shared` (esquemas Zod, constantes, DTOs)
- [x] Configuración validada al arrancar, logger estructurado, `AppError` y manejador central, `X-Request-Id`
- [x] Cliente Turso, transacciones, runner de migraciones con checksum, `0001_init` y `0002_default_catalog_config`
- [x] Script `create-admin`
- [x] Autenticación: registro, login, logout, sesiones opacas deslizantes, recuperación y verificación por correo,
      perfil y cambio de contraseña, roles
- [x] Módulos: géneros, etiquetas, licencias, beats (admin, con reglas de publicación), catálogo público con filtros,
      contacto, bandeja de mensajes, ajustes del sitio, usuarios, registro de correos, estadísticas
- [x] Almacenamiento S3/R2 con subidas prefirmadas y verificación, limpieza de subidas abandonadas
- [x] Previews protegidas generadas con ffmpeg (voice tag periódico) y forma de onda
- [x] Nodemailer: transporte SMTP, maquetación y 9 plantillas, cola persistente con reintentos
- [x] Seguridad transversal: helmet, CORS con lista blanca, CSRF, rate limits, validación estricta, auditoría
- [x] 58 pruebas (unitarias e integración contra libSQL real, ffmpeg real, dobles de S3 y SMTP)
- [x] Prueba de humo del servidor compilado (migraciones, admin, login, panel, cierre ordenado)

Trasladado a la Fase 4 por depender de los pagos: checkout, webhooks, pedidos, emisión de licencias, descargas,
liberación de reservas y ventas en el panel (el esquema de BD y las plantillas de correo ya están listos).
Trasladado a la Fase 3: `sitemap.xml` (va junto con el SEO del frontend).

## Fase 3 — Frontend
1. Vite + React + TS, router, React Query, `apiClient` tipado.
2. Sistema de diseño: tokens, tipografía, componentes base.
3. Layouts: público, cuenta, admin (lazy).
4. Reproductor persistente.
5. Páginas públicas: inicio, catálogo (filtros en la URL), beat, sobre nosotros, contacto, licencias.
6. Autenticación y área del cliente.
7. Panel de administración.

## Fase 4 — Integración
1. Carrito y `checkout/quote`.
2. Checkout con reservas de exclusivas y pasarela.
3. Webhooks, emisión de licencias, correos de compra y de entrega.
4. Descargas protegidas.
5. Reembolsos/disputas.
6. Pruebas de concurrencia (dos checkouts simultáneos de la misma exclusiva → solo uno gana).

## Fase 5 — Pruebas y producción
1. Pruebas E2E de los flujos principales.
2. Revisión de seguridad (checklist de [06](06-seguridad.md)).
3. Rendimiento: Lighthouse, tamaños de bundle, imágenes.
4. Accesibilidad: teclado, lector de pantalla, contraste.
5. Configuración de producción, CI y documentación de instalación/despliegue (`11-despliegue.md`).
