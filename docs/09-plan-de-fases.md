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
- [x] 59 pruebas (unitarias e integración contra libSQL real, ffmpeg real, dobles de S3 y SMTP)
- [x] Prueba de humo del servidor compilado (migraciones, admin, login, panel, cierre ordenado)

Trasladado a la Fase 4 por depender de los pagos: checkout, webhooks, pedidos, emisión de licencias, descargas,
liberación de reservas y ventas en el panel (el esquema de BD y las plantillas de correo ya están listos).
Trasladado a la Fase 3: `sitemap.xml` (va junto con el SEO del frontend).

## Fase 3 — Frontend ✅ (2026-12-06)
Detalle en [11-frontend.md](11-frontend.md).
- [x] Vite + React 19 + TS, React Router con todas las páginas en carga diferida, React Query, cliente de API tipado
- [x] Sistema de diseño: tokens, tipografía autoalojada, componentes base (botones, formularios, avisos, diálogos,
      toasts, paginación, estados de carga/vacío/error)
- [x] Layouts público y de administración; guards de ruta (la autorización real sigue en la API)
- [x] Reproductor persistente (cola, forma de onda, volumen, Media Session, recuento de escuchas)
- [x] Páginas públicas: inicio, catálogo con filtros en la URL, ficha del beat, licencias, sobre nosotros, contacto
- [x] Autenticación (login, registro, recuperación, restablecimiento, verificación) y área del cliente
- [x] Panel: resumen con gráfico, beats (editor con subidas directas con progreso, preview, licencias y precios,
      publicación), licencias, géneros y etiquetas, mensajes, usuarios, registro de correos, ajustes y voice tag
- [x] SEO: metadatos por ruta, JSON-LD, `robots.txt`, `sitemap.xml` en la API (ADR-0009)
- [x] 32 pruebas del frontend; verificación en navegador real contra la API compilada (escritorio y móvil)

Ajustes en la API durante la fase: `sitemap.xml`; tipos de archivo de las licencias en orden canónico
(MP3 · WAV · Stems); ajustes, licencias y taxonomías públicas con `Cache-Control: no-cache` (revalidación con ETag)
para que los cambios del panel se vean al momento.

Trasladado a la Fase 4 (para no mostrar botones sin función ni pagos simulados): carrito, botón de compra,
checkout, "Mis compras"/descargas en la cuenta y ventas en el panel.
Trasladado a la Fase 5: prerender de rutas públicas (ADR-0009), resuelto con metadatos en el edge (ADR-0012).

## Fase 4 — Integración ✅ (2026-12-06)
1. ✅ Carrito (localStorage, solo identificadores) y `checkout/quote`; botón de compra en cada licencia de la ficha.
2. ✅ Checkout con Stripe Checkout: idempotencia, un checkout abierto por cliente, reserva atómica de exclusivas,
   solo tarjeta (ADR-0010).
3. ✅ Webhook firmado e idempotente; emisión de licencias; correos de confirmación, entrega y aviso al admin.
4. ✅ Descargas protegidas (sesión y enlace firmado de 7 días), contrato PDF; licencias y pedidos en `/cuenta`;
   ventas en el panel (detalle, reembolso, reenvío de la entrega).
5. ✅ Reembolsos y disputas (anulación de licencias), pagos que no cuadran (`needs_review` + reembolso automático),
   liberación manual de reservas y vuelta a la venta de exclusivas reembolsadas.
6. ✅ Pruebas: 27 nuevas en la API (incluida la de dos checkouts simultáneos de la misma exclusiva) y 4 en la web;
   verificación en navegador contra el servidor real.

Pendiente de configuración (no de código): claves de Stripe y endpoint de webhook ([08 §Stripe](08-servicios-externos.md#stripe)).

## Fase 5 — Pruebas y producción ✅ (2026-12-06)
1. ✅ E2E con Playwright en el repositorio (18 pruebas, escritorio y móvil) contra la API y la web compiladas, con la
   CSP de producción activa; `npm run ci` como verificación completa (sin CI remoto, D-28). Ver [13](13-pruebas.md).
   El pago en la página de Stripe queda como prueba manual con claves de test ([12 §7](12-despliegue.md#7-prueba-de-humo-en-producción-antes-de-anunciar-la-web)).
2. ✅ Revisión de seguridad ([06 §Revisión](06-seguridad.md#revisión-de-la-fase-5)): CSP y cabeceras en el edge,
   redirección `next` endurecida, API solo en `127.0.0.1`, sin *sourcemaps* públicos, `npm audit` sin avisos.
3. ✅ Rendimiento: chunk inicial de la app de 42 a 16 kB gzip (paquete compartido sin efectos secundarios), rutas
   diferidas, caché inmutable de assets. SEO para redes sociales con metadatos en el edge (ADR-0012, sustituye el prerender).
4. ✅ Accesibilidad: contraste AA del texto secundario y 3:1 en los controles, foco visible también en alto contraste,
   pruebas automáticas de teclado, etiquetas, `alt` y encabezados.
5. ✅ Producción: web en Vercel (D-32), API en el VPS con PM2 y Nginx como el resto de apps del cliente (D-29,
   ADR-0011), migraciones al arrancar (D-33), ffmpeg instalado en el VPS y guía completa en [12](12-despliegue.md).

Pendiente de configuración (no de código): dominios, cuentas de los servicios y la prueba de humo de [12 §7](12-despliegue.md#7-prueba-de-humo-en-producción-antes-de-anunciar-la-web).

## Fases 6–11 — Reorientación a servicios y productos (planificadas, 2026-12-07)
El cliente vende sobre todo servicios (online y en su estudio) y productos digitales; los beats pasan a segundo plano.
Plan detallado en [14](14-plan-servicios-y-productos.md) y decisiones D-35 a D-45 en [07](07-decisiones-pendientes.md).
- [x] Fase 6 — Limpieza del código, sin cambios visibles (2026-12-07)
- [x] Fase 7 — Servicios: datos, API y panel (2026-12-07)
- [x] Fase 8 — Servicios: web pública (precio visible y consulta por el formulario, sin pago)
- [x] Fase 9 — Productos digitales con pago y descarga (drumkits y plantillas vocales) (2026-12-08)
- [x] Fase 10 — Portada nueva, beats como sección secundaria y marca MPR Beats (2026-12-08)
- [ ] Fase 11 — Documentación, pruebas y puesta en producción
