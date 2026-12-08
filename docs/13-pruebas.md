# 13 — Pruebas

| Nivel | Herramienta | Dónde | Qué cubre | Comando |
|---|---|---|---|---|
| Unitarias e integración de la API | Vitest + Supertest | `apps/api/test` | Endpoints reales contra una BD libSQL en memoria con las migraciones reales; Stripe, S3 y SMTP sustituidos por dobles en el borde | `npm run test -w @beats/api` |
| Unitarias de la web | Vitest + Testing Library (jsdom) | `apps/web/src/**/*.test.ts(x)` | Lógica de cliente (carrito, formularios, formato), metadatos SEO, middleware del edge y CSP | `npm run test -w @beats/web` |
| E2E | Playwright (Chromium) | `e2e/` | Flujos completos en un navegador real contra la API y la web **compiladas** | `npm run test:e2e` |
| Todo | — | — | typecheck (incluido `e2e/`), unitarias, build, `middleware.js` al día y E2E, en ese orden | `npm run ci` |

No hay CI remoto (D-28): `npm run ci` es lo que se ejecuta antes de etiquetar una versión. El script de despliegue
vuelve a pasar las pruebas de la API en el servidor.

## E2E

`npm run test:e2e` requiere haber compilado (`npm run build`; `npm run ci` ya lo hace). La primera vez:
`npx playwright install chromium`.

Playwright arranca dos servidores ([e2e/playwright.config.ts](../e2e/playwright.config.ts)):

1. **API** (`e2e/support/start-api.ts`, puerto 4010): crea una BD nueva en un directorio temporal, aplica las migraciones
   reales, siembra cinco beats publicados con sus archivos y licencias y un producto publicado («Drumkit E2E»), crea un administrador y arranca
   `apps/api/dist/server.js`. Son **datos de prueba** en una BD desechable; nunca tocan la BD de desarrollo.
2. **Web** (`vite preview`, puerto 4173): el build de producción, con el proxy a la API y **las mismas cabeceras de
   seguridad que en producción** (CSP incluida). Cualquier violación de la CSP hace fallar la prueba.

Servicios externos:

| Servicio | En los E2E |
|---|---|
| Almacenamiento (S3) | Servidor local (puerto 4012) que solo acepta URLs firmadas y sirve un PNG y un MP3 generado con ffmpeg (sin ffmpeg se omite la prueba del reproductor). Como en producción (ADR-0013), portadas y previews pasan por `/media` de la API y su redirección firmada; la prueba de la ficha comprueba que la portada se pinta |
| Descargas | La API firma URLs reales; la prueba comprueba la redirección `302` a la URL firmada, sin descargar |
| Stripe | Sin clave: la creación de la sesión falla (se comprueba el mensaje y que el carrito no se pierde) y el pedido pendiente se registra igual que lo haría la API. Con `E2E_STRIPE_SECRET_KEY=sk_test_…`, la sesión es real y la prueba llega hasta `checkout.stripe.com` |
| Webhooks de Stripe | Eventos firmados con el secreto del webhook mediante la librería oficial: la API los verifica igual que en producción |
| SMTP | Puerto cerrado: los correos quedan en la cola con reintentos (no bloquean ninguna compra, que es lo que se comprueba) |

Cada prueba falla además si hay **errores en la consola del navegador** (salvo los códigos HTTP esperados de cada flujo).

| Archivo | Flujos |
|---|---|
| `publico.spec.ts` | Portada (orden de secciones, título de la marca, tres accesos), Licencias bajo Beats en el menú, catálogo con filtros, ficha (título y metadatos sin duplicar) — también en móvil —, reproductor persistente, contacto, servicios (precio sin compra, desplegable, «Consultar este servicio» → contacto preseleccionado → mensaje en el panel con servicio y filtro), estudio en móvil, 404 |
| `cuentas.spec.ts` | Registro, perfil, cierre de sesión, entrada, credenciales incorrectas, cliente sin acceso al panel ni a su API |
| `compra.spec.ts` | Carrito sin sesión → registro → pago → webhook → biblioteca, descargas (302 firmado) y contrato PDF; recompra bloqueada; producto digital (menú → tienda → ficha → carrito → pago → descarga del ZIP con sus condiciones y sin PDF → recompra bloqueada); beat reservado; enlace caducado |
| `panel.spec.ts` | Ventas → detalle → diálogo de reembolso → reembolso confirmado por Stripe → licencia anulada; liberar una reserva; servicios (editar con vista previa, regla de precio, ocultar, reordenar); productos (crear un borrador, qué falta para publicar, precio, borrador fuera de la tienda, textos de la página) |
| `accesibilidad.spec.ts` | "Saltar al contenido", foco visible (también en alto contraste), campos etiquetados, `alt` en imágenes, un `h1` por página (también en la tienda y la ficha de producto) |

El almacenamiento simulado solo sirve lecturas: las subidas de archivos (portadas, ZIP) se prueban en las pruebas de
la API con el flujo real de ticket y confirmación, y el E2E del panel se limita a lo que no necesita subir nada.

Resultados: `e2e/.report/index.html` (`npx playwright show-report e2e/.report`); trazas y capturas de los fallos en
`e2e/.results/` (`npx playwright show-trace …`). Ambas carpetas están en `.gitignore`.

## Pago real en modo test (manual)

Lo que los E2E no pueden automatizar sin credenciales es la página de pago de Stripe. Antes de cada versión con
cambios en pagos: API local con `sk_test_…`, `stripe listen --forward-to localhost:4000/api/v1/payments/webhook/stripe`
y una compra con la tarjeta `4242 4242 4242 4242` ([12 §7](12-despliegue.md#7-prueba-de-humo-en-producción-antes-de-anunciar-la-web)).
