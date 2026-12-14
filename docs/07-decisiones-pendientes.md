# 07 — Decisiones pendientes

**Estado: todas las decisiones cerradas el 2026-12-06** (D-01, D-02, D-03 y D-05 respondidas explícitamente; el resto, propuesta por defecto aceptada).

**2026-12-07 — Reorientación a servicios y productos** ([14](14-plan-servicios-y-productos.md)): D-35 a D-37 cerradas por el cliente; D-38 a D-45, propuesta por defecto aceptada (2026-12-07).

Preguntas que debían resolverse antes de la Fase 2. Junto a cada una, la **propuesta por defecto**
que se aplicará si no se indica otra cosa. Al cerrarse, se anota la respuesta y, si es arquitectónica, se crea un ADR.

## Bloqueantes (afectan al modelo de datos o a la arquitectura)

| # | Pregunta | Propuesta por defecto | Respuesta |
|---|---|---|---|
| D-01 | ¿Tienda de **un solo productor/marca** o **marketplace** con varios productores que publican y cobran? | Un solo productor/marca (roles admin/cliente). Esquema preparado para añadir `producer_id` más adelante | ✅ Un solo productor/marca (2026-12-06) |
| D-02 | ¿Pasarela de pago? (Stripe, PayPal, ambas) | Stripe Checkout (tarjeta, Apple/Google Pay; PayPal se puede activar dentro de Stripe en la UE) | ✅ Stripe Checkout (2026-12-06) |
| D-03 | ¿Se permite comprar **sin cuenta** (como invitado)? | Cuenta obligatoria (más simple para descargas y licencias); el registro se integra en el checkout | ✅ Cuenta obligatoria (2026-12-06) |
| D-04 | ¿Almacenamiento de archivos? | Cloudflare R2 (S3-compatible, sin coste de salida) | ✅ Propuesta por defecto (2026-12-06). **Actualizada por D-34:** Backblaze B2 con un bucket privado |
| D-05 | ¿Previews: las sube el admin ya preparadas o las **genera el servidor** (ffmpeg: MP3 128 kbps + *voice tag* periódico)? | Generación automática con ffmpeg (requiere ffmpeg en el servidor y subir el audio del tag) | ✅ Generadas por el servidor con ffmpeg (2026-12-06) |

## Negocio y licencias

| # | Pregunta | Propuesta por defecto | Respuesta |
|---|---|---|---|
| D-06 | Moneda(s) | Una sola: EUR | ✅ Propuesta por defecto (2026-12-06) |
| D-07 | Impuestos (IVA de servicios digitales UE / facturas) | Stripe Tax o precios con IVA incluido; facturas/recibos emitidos por Stripe | ✅ Propuesta por defecto (2026-12-06) |
| D-08 | Mientras una exclusiva está **reservada**, ¿se bloquean las ventas no exclusivas del beat? | Sí | ✅ Propuesta por defecto (2026-12-06) |
| D-09 | Tras vender la exclusiva, ¿las licencias no exclusivas ya vendidas siguen vigentes? | Sí (práctica estándar) | ✅ Propuesta por defecto (2026-12-06) |
| D-10 | ¿Carrito con varios beats o compra individual? | Carrito con varios beats | ✅ Propuesta por defecto (2026-12-06) |
| D-11 | ¿Generar un **contrato de licencia en PDF** por compra? | Sí, con número de licencia, partes, beat y condiciones (añade 1 dependencia: `pdfkit`) | ✅ Propuesta por defecto (2026-12-06) |
| D-12 | ¿Límite de descargas por licencia o caducidad de los enlaces? | Sin límite de descargas desde la cuenta; enlaces del correo válidos 7 días (se pueden regenerar desde la cuenta) | ✅ Propuesta por defecto (2026-12-06). Implementado: desde la cuenta se descarga sin enlaces; el admin puede reenviar el correo con enlaces nuevos |
| D-13 | Licencias iniciales: nombres, precios, archivos y límites | Las de la tabla de [05](05-compras-y-licencias.md#1-modelo-de-licencias); editables en el panel | ✅ Propuesta por defecto (2026-12-06) |
| D-14 | ¿Descuentos (p. ej. "compra 2, llévate 1"), cupones? | Fuera del alcance inicial; el esquema lo permite añadir | ✅ Propuesta por defecto (2026-12-06) |
| D-15 | ¿Ofertas por la exclusiva ("make an offer") en lugar de precio fijo? | Precio fijo | ✅ Propuesta por defecto (2026-12-06) |

## Producto y contenido

| # | Pregunta | Propuesta por defecto | Respuesta |
|---|---|---|---|
| D-16 | Idioma(s) de la web | Solo español, textos centralizados para facilitar i18n futura | ✅ Propuesta por defecto (2026-12-06) |
| D-17 | Nombre artístico/marca, logo, colores de marca, fuentes | Se definen en tokens; se necesita nombre y logo | ✅ Propuesta por defecto (2026-12-06) |
| D-18 | Contenido de "Sobre nosotros": ¿texto fijo o editable desde el panel? | Editable desde el panel (`site_settings`) | ✅ Propuesta por defecto (2026-12-06) |
| D-19 | SEO: ¿basta SPA con metadatos o se necesita prerender (previsualizaciones en redes)? | SPA + prerender de rutas públicas | ✅ Propuesta por defecto (2026-12-06). Metadatos, JSON-LD y sitemap en la Fase 3; prerender en la Fase 5 (ADR-0009) |
| D-20 | ¿Verificación de email obligatoria para comprar? | No obligatoria para comprar; sí se envía el correo | ✅ Propuesta por defecto (2026-12-06) |
| D-21 | ¿Forma de onda en el reproductor? (requiere calcular picos al subir el preview) | Sí, calculada en el servidor al procesar el preview | ✅ Propuesta por defecto (2026-12-06) |
| D-22 | Requisitos legales: aviso legal, privacidad, cookies, términos de venta | Páginas estáticas con textos que proporcione el cliente | ✅ Propuesta por defecto (2026-12-06) |

## Infraestructura

| # | Pregunta | Propuesta por defecto | Respuesta |
|---|---|---|---|
| D-23 | Dominio | `tudominio.com` + `api.tudominio.com` | ✅ Propuesta por defecto (2026-12-06) |
| D-24 | Hosting de la API y del frontend | API en Render/Railway/Fly.io; frontend en Cloudflare Pages | ✅ Propuesta por defecto (2026-12-06). **Actualizada (Fase 5):** la API va en un VPS propio (D-29) y el frontend en **Vercel** (D-32) |
| D-25 | Proveedor SMTP | Uno transaccional (Brevo, Postmark, SES…) con SPF/DKIM/DMARC configurados | ✅ Propuesta por defecto (2026-12-06) |
| D-26 | ¿Ya existen cuentas de Turso, Stripe, R2, SMTP? | Se crearán; en desarrollo se usan modos *test* y una BD Turso de desarrollo | ✅ Propuesta por defecto (2026-12-06) |
| D-27 | Volumen esperado (nº de beats, tráfico) | Cientos de beats, tráfico moderado: una instancia de API es suficiente | ✅ Propuesta por defecto (2026-12-06) |

## Fase 5 — Producción (2026-12-06)

| # | Pregunta | Propuesta por defecto | Respuesta |
|---|---|---|---|
| D-28 | ¿Integración continua? | GitHub Actions | ✅ **Sin CI por ahora**: un único `npm run ci` local (typecheck, tests, build y E2E) que se ejecuta antes de desplegar |
| D-29 | ¿Despliegue de la API? | Docker (Render/Fly/VPS) | ✅ **VPS propio del cliente con PM2**, como sus otras apps: Node + ffmpeg, Nginx + Certbot delante y su `deploy.sh` común ([ADR-0011](adr/0011-despliegue-vps-pm2-nginx.md)). Ajusta D-24 |
| D-30 | SEO y vistas previas en redes (completa D-19) | Metadatos en el edge | ✅ **Middleware en el edge** que inyecta título, descripción, Open Graph y JSON-LD por ruta pidiendo los datos a la API ([ADR-0012](adr/0012-metadatos-seo-en-el-edge.md)). Sustituye el prerender |
| D-31 | ¿E2E dentro del repositorio? | Playwright | ✅ **Playwright** (`@playwright/test`, solo desarrollo) |
| D-32 | ¿Hosting del frontend? | Cloudflare Pages (D-24) | ✅ **Vercel** (indicado por el cliente): Routing Middleware para metadatos, 404 reales y CSP; `vercel.json` para caché y cabeceras fijas |
| D-33 | ¿Cómo se aplican las migraciones en producción? | Paso del despliegue | ✅ **Al arrancar la API**: el script de despliegue común no tiene paso de migración; seguro con una instancia y migraciones aditivas ([ADR-0011](adr/0011-despliegue-vps-pm2-nginx.md)) |
| D-34 | ¿Almacenamiento sin bucket público? | R2 con bucket público (D-04) | ✅ **Backblaze B2, un bucket privado**: portadas y previews por `GET /media/…`, que redirige a una URL firmada cacheable ([ADR-0013](adr/0013-media-por-redireccion-firmada.md)) |


Tomadas al construir la compra, dentro de lo ya decidido. Detalle en [ADR-0010](adr/0010-pasarela-webhooks-y-reglas-de-reserva.md).

| # | Decisión | Motivo |
|---|---|---|
| I-01 | Un solo checkout abierto por cliente: abrir otro cancela el anterior | Evita reservas bloqueadas y cobros duplicados |
| I-02 | Solo pago con tarjeta (incluye Apple Pay y Google Pay) | Confirmación inmediata: el pago no puede llegar con la reserva vencida |
| I-03 | Una exclusiva no se reserva si otro cliente tiene un pago pendiente de ese beat | Complementa D-08 en el sentido contrario |
| I-04 | Pago que llega tarde o no cuadra → se entrega si sigue siendo válido; si no, `needs_review` + reembolso automático | Nunca entregar algo incorrecto ni quedarse un cobro sin entregar |
| I-05 | Los reembolsos se solicitan a Stripe; las licencias se anulan al recibir `charge.refunded` | Una sola ruta para reembolsos del panel y del dashboard de Stripe |
| I-06 | Reembolsos parciales no anulan licencias | No hay cupones ni ajustes de precio (D-14); se gestionan a mano |
| I-07 | Una exclusiva reembolsada no vuelve sola a la venta; el admin decide | Puede haber acuerdos con el comprador fuera de la web |
| I-08 | Carrito en `localStorage` con solo identificadores; máximo 20 beats | Precios siempre del servidor; sin carrito en BD para invitados |

## Reorientación: servicios y productos (2026-12-07)

Plan en [14](14-plan-servicios-y-productos.md). Todas cerradas el 2026-12-07.

| # | Pregunta | Propuesta por defecto | Respuesta |
|---|---|---|---|
| D-35 | ¿Qué se hace con la venta de beats? | Quitarla y dejar «Beats personalizados» como servicio | ✅ **Se mantiene tal cual**, como sección secundaria (2026-12-07) |
| D-36 | ¿Adónde lleva el botón de contacto de los servicios? | DM de Instagram | ✅ **Formulario de la web** con el servicio ya seleccionado (2026-12-07) |
| D-37 | ¿Los productos digitales se compran con cuenta o sin ella? | Con cuenta | ✅ **Con cuenta**, como los beats (2026-12-07) |
| D-38 | ¿Se mantiene el script `create-admin`? El administrador de producción se asigna desde la BD | Mantenerlo: crea el primer administrador en entornos nuevos y en local sin tocar la BD a mano | ✅ Propuesta por defecto (2026-12-07) · Fase 6 |
| D-39 | ¿El formulario de contacto pide un dato para responder por DM? | Campo opcional «Instagram o teléfono» | ✅ Propuesta por defecto (2026-12-07) · Fase 7 |
| D-40 | ¿Servicios editables desde el panel o fijos en el código? | Editables desde el panel (tabla `services`), con los 9 servicios del cliente como carga inicial | ✅ Propuesta por defecto (2026-12-07) · Fase 7 |
| D-41 | Navegación principal | Servicios online · Estudio · Productos · Beats · Sobre nosotros · Contacto | ✅ Propuesta por defecto (2026-12-07) · Fase 8 |
| D-42 | ¿Una página por categoría o una por servicio? | Una por categoría (`/servicios-online`, `/estudio`) con el contenido completo de cada servicio | ✅ Propuesta por defecto (2026-12-07) · Fase 8 |
| D-43 | ¿Los productos tienen demo de audio? | Opcional: un MP3 público subido tal cual, sin voice tag, que suena en el reproductor de la web | ✅ Propuesta por defecto (2026-12-07) · Fase 9 |
| D-44 | ¿Contrato PDF para los productos? | No: condiciones de uso en la ficha, el correo de entrega y la cuenta, con copia guardada en el pedido | ✅ Propuesta por defecto (2026-12-07) · Fase 9 |
| D-45 | Orden de la portada | Estudio → tres apartados → productos destacados → beats destacados → «¿Tienes un proyecto en mente?» | ✅ Propuesta por defecto (2026-12-07) · Fase 10 |
| D-46 | ¿Cómo admiten pedidos, licencias emitidas y descargas dos tipos de artículo (licencia de beat o producto)? | Unificar: una migración reconstruye `order_items`, `license_grants` y `downloads` copiando sus datos, en una sola transacción | ✅ **Unificar** (2026-12-07) · Fase 9 · [ADR-0014](adr/0014-pedidos-con-beats-y-productos.md) |
| D-47 | ¿Hay ventas reales en producción antes de aplicar esa migración? | Comprobarlo antes de desplegar | ✅ **Solo pedidos de prueba** (Stripe en modo test), según el responsable (2026-12-07). Aun así, la migración copia todas las filas y se prueba con datos |
| D-48 | Logo y colores de MPR Beats (D-17) | Mientras el cliente no los facilite: logotipo de texto «MPR Beats» con el diseño actual (tema oscuro, acento ámbar) y favicon con el mismo símbolo; se cambian en los tokens cuando lleguen | ✅ **Logotipo de texto** (2026-12-08) · Fase 10 |
| D-49 | Textos de la portada (presentación del estudio y tres apartados): ¿editables o fijos? | Editables en Ajustes | ✅ **Fijos en el código** (2026-12-08) · Fase 10. El antiguo «eslogan» de Ajustes pasa a ser la descripción de la portada para buscadores y redes |
| D-51 | Fuentes de los PDF de entrega (manual y documentación) | Antes eran temporales y se perdieron | ✅ **En el repo**, `docs/entrega/`, con `npm run docs:pdf` (2026-12-08) · Fase 11 |
| D-52 | Nombre de los PDF de entrega | — | ✅ **«MPR Beats - Manual de usuario.pdf»** y **«MPR Beats - Documentación de entrega.pdf»** (2026-12-08) |
| D-53 | ¿Quién despliega en producción? | — | El responsable despliega la web (Vercel, automático al hacer push). La API de las fases 7–10 la desplegó Claude a petición expresa el 2026-12-08, con copia previa de la BD |
| D-50 | «Licencias pasa a colgar de Beats»: ¿cambia la dirección? | Mantener `/licencias` (ya la enlazan correos, contratos y buscadores) con la ruta «Beats / Licencias» y enlace desde el catálogo | ✅ **Mantener `/licencias`** (2026-12-08) · Fase 10 |

## Rediseño visual (2026-12-14)

Propuesta revisada en un lienzo (fuentes, paleta y bocetos). Detalle en [ADR-0015](adr/0015-identidad-visual-mpr.md).

| # | Pregunta | Propuesta por defecto | Respuesta |
|---|---|---|---|
| D-54 | Colores de la marca (cierra D-48 en lo que toca al color) | Tomarlos del Instagram @mpr.beats | ✅ **Verde MPR `#33d63a`** sobre negro con matiz verde; sustituye al ámbar (2026-12-14) |
| D-55 | Tipografía | Opción A: Archivo + IBM Plex Mono | ✅ **Opción A** (2026-12-14) |
| D-56 | Foto del estudio en la portada | Campo nuevo en Ajustes (migración + panel) o imagen fija en el código | ⏳ Pendiente: falta la foto en alta resolución y elegir opción |
| D-57 | Logo gráfico de MPR Beats | Seguir con el logotipo de texto hasta tener el original | ⏳ Pendiente: falta el archivo original (SVG o PNG transparente). Mientras, logotipo de texto en cursiva negra condensada con LED verde y favicon «M» (fase c, 2026-12-14) |
| D-58 | Títulos genéricos de la portada («¿Qué necesitas?», «¿Tienes un proyecto en mente?») | Proponer alternativas sin cambiarlos (D-49) | ⏳ Pendiente |
| D-60 | Eliminar usuarios desde el panel | Sin pedidos, borrado completo. Con pedidos, **anonimizar**: la cuenta pierde correo, nombre, contraseña, sesiones, tokens, correos sin pedido y el user-agent de sus descargas, y queda marcada (`deleted_at`) y sin acceso; pedidos y licencias se conservan (registro de venta y prueba de la licencia, con el nombre y correo de la compra). Con un pago en curso, no. Además, desactivar/reactivar. Nunca la propia cuenta ni la de otro admin | ✅ Decidido e implementado (2026-12-14) |
| D-61 | Quitar de Ajustes lo que la web ya no usa | Fuera la descripción de la portada (`heroTagline`) y el título y texto de «Sobre nosotros» (`aboutTitle`, `aboutBody`): la web usa textos fijos (descripción de los servicios para buscadores; entradilla de `features/about/story.ts`). Migración 0008 borra los valores guardados. Se quedan el nombre artístico, las redes y el voice tag | ✅ Decidido e implementado (2026-12-14) |
| D-62 | Limpieza de código sin uso | Fuera: `PageHeader`, `Prose` y estilos sin uso; la fuente IBM Plex Mono de la web (ya no la usaba ningún estilo) y tokens CSS huérfanos (`--font-mono`, `--c-rec`…); tipos compartidos sin uso; las URL `.png` de las imágenes para redes (desde el 2026-12-14 son `.jpg`; la tienda aún no ha abierto al público). Se quedan las columnas de la base de datos. Segunda pasada: sin duplicados (panel de publicación, formularios de ajustes, buscadores del panel, `formatMoney` en `@beats/shared`, un solo ejecutor de ffmpeg y una sola preparación de portadas para las imágenes para redes) | ✅ Decidido e implementado (2026-12-14) |
| D-59 | Vista previa al compartir un beat o producto en redes | Imagen 1200×630 generada por la API: portada centrada sobre su propio color difuminado, título, datos y precio (ADR-0016; rediseño centrado 2026-12-14) | ✅ Implementada (2026-12-14) |
