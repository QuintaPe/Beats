# 14 — Reorientación: servicios, productos digitales y beats

Plan de trabajo por fases para adaptar la plataforma a lo que pide el cliente (MPR Beats, 2026-12-07) y quitar lo
que sobra del código. Cada fase termina como las anteriores: TypeScript sin errores, pruebas en verde,
documentación al día y despliegue.

## 1. Qué pide el cliente

La web le parece bien, pero su negocio no es vender beats por la web («como mucho una o dos»), sino sus
**servicios**. Quiere tres apartados:

| Apartado | Contenido | ¿Se paga en la web? |
|---|---|---|
| **Servicios online** | Mezcla y master (50 €/canción), Master (30 €/canción), Plantilla vocal personalizada para FL Studio (consultar), EP / Álbum (presupuesto personalizado), Beats personalizados (130 €) | **No.** Precio visible y botón de contacto: cobra al entregar el trabajo |
| **Servicios presenciales** (estudio en Palma de Mallorca) | Express, 1 canción (70 €), Doble, 2 canciones (120 €), Emergente, 3 canciones (170 €), Horas adicionales (20 €/hora) | **No.** Precio visible y botón de contacto (reserva previa) |
| **Productos digitales** | Drumkits y plantillas vocales de FL Studio | **Sí.** Pago con Stripe y descarga inmediata |

Además: una sección «Información importante antes de contratar» (online, presencial y productos) y el cierre
«¿Tienes un proyecto en mente?».

### Decisiones ya tomadas (2026-12-07)

- **La venta de beats se mantiene** tal cual, como sección secundaria (D-35).
- **El contacto de los servicios es el formulario de la web**, con el servicio ya seleccionado; los mensajes
  llegan al panel y por correo (D-36).
- **Los productos se compran con cuenta**, como los beats: descargas siempre disponibles en «Mi cuenta» (D-37).

## 2. Qué se reutiliza y qué cambia

| Pieza actual | Destino |
|---|---|
| Cuentas, sesiones, recuperación, panel, correo, almacenamiento, subidas, seguridad, SEO en el edge | Se reutiliza sin cambios |
| Carrito, checkout, webhooks, pedidos, reembolsos, descargas firmadas | Se **generaliza** para dos tipos de artículo: licencia de beat y producto digital |
| Formulario de contacto y bandeja de mensajes | Se amplía con el servicio de interés (y un contacto opcional, D-39) |
| Ajustes del sitio | Se amplían con los textos de «Información importante» y el cierre |
| Beats, licencias, exclusivas, previews con voice tag, contratos PDF | Se mantienen; pasan a segundo plano en la navegación y la portada |
| Inicio y navegación | Se rediseñan alrededor de los tres apartados |

## 3. Fases

### Fase 6 — Limpieza del código ✅ (2026-12-07)

Objetivo: dejar el código sin restos antes de ampliarlo. No cambia nada para el usuario.

- [x] Quitado el tipo de archivo `document`, que nunca se usa, del tipo `AssetRow` (`uploads.ts`). La restricción
      `CHECK` de `media_assets` lo sigue admitiendo hasta la migración de reconstrucción de la Fase 9.
- [x] Quitado el `export` de 31 símbolos de la API y la web que solo se usan dentro de su archivo (ni otros
      módulos ni las pruebas los importan): tipos de filas (`BeatFileRow`, `LicenseRow`, `AssetRow`…), funciones
      internas (`priceItems`, `toQuote`, `loadGrant`, `verifyDownloadToken`, `scopeForKind`, `addMs`,
      `licenseFeatures`, `beatToValues`, `serializeTags`, `fullTitle`…) y constantes (`MIGRATIONS_DIR`,
      `MESSAGE_STATUS_LABEL`, `catalogKeys`…). `IssuedSession` sigue exportado porque forma parte del tipo de
      retorno de funciones públicas.
- [x] `@beats/shared` no se toca: es el contrato entre web y API y publica a propósito el tipo inferido de cada
      esquema y sus constantes (p. ej. `ContactInput`, que usará la Fase 7), aunque hoy no se importen.
- [x] Script `create-admin`: se mantiene (D-38).
- [x] Sin archivos huérfanos (`types/express.d.ts` es una declaración global). Sin dependencias sobrantes: las
      que no aparecen en un `import` son tipos (`@types/*`), herramientas de línea de comandos (`tsx`,
      `pino-pretty`, `typescript`) o dependencias que exige otra librería (`@testing-library/dom`).
- [x] `npm run ci` en verde: 89 pruebas de API, 51 de web y 18 E2E; `middleware.js` sin cambios.

### Fase 7 — Servicios: datos, API y panel ✅ (2026-12-07)

Objetivo: que el cliente pueda gestionar sus servicios y precios desde el panel, sin tocar código (D-40).

- [x] Migración `0004_services.sql`: tabla `services` con categoría (`online` | `studio`), título, subtítulo
      («2 canciones completas»), slug, precio en céntimos (opcional), texto del precio, resumen, contenido, nota
      importante, «Ideal para», orden, destacado y activo. Una restricción `CHECK` impide guardar un servicio sin
      precio y sin texto del precio.
- [x] Formato del contenido: `parseRichText` en `@beats/shared` (`## ` subtítulo, `- `/`* `/`• ` lista, `1. `
      pasos, línea en blanco entre párrafos) y el componente `RichText` de la web, sin dependencias nuevas y sin
      HTML (no hay inyección posible). Las condiciones de las licencias siguen como texto con saltos de línea;
      pasarlas a este formato queda para la Fase 11.
- [x] Carga inicial con los **9 servicios del texto del cliente** y su redacción, editables luego.
- [x] Ajustes nuevos: introducción e «Información importante» de servicios online y de servicios presenciales, y
      el cierre «¿Tienes un proyecto en mente?» (título y texto). La «Información importante» de productos se
      añade con los productos (Fase 9).
- [x] API pública: `GET /services` (`?category=`) y `GET /services/:slug`, solo activos. API del panel: alta,
      edición, ordenación por categoría (`PUT /admin/services/order`), activar/desactivar y borrado, todo auditado.
- [x] Contacto: campos opcionales `serviceId` y `replyContact` («Instagram o teléfono», D-39). El mensaje guarda
      una copia del nombre del servicio (se conserva si el servicio se borra o renombra); el correo al
      administrador lo indica en el asunto (`[Contacto · Doble] …`) y en la tabla de datos, y la confirmación al
      remitente también.
- [x] Panel: sección **Servicios** (tablas por categoría con orden ↑/↓, editor con vista previa del contenido,
      «Textos de las páginas»); la bandeja de mensajes muestra el servicio y filtra por él.
- [x] **Corrección encontrada al probar:** con `.partial()`, Zod rellenaba los valores por defecto de los campos
      no enviados, así que editar solo el nombre de una licencia devolvía su descripción, límites, orden y estado a
      los valores por defecto (y lo mismo con beats, géneros y ajustes). Nuevo `parsePatch`, que solo deja pasar
      los campos enviados, en todos los `PATCH` y en `PUT /admin/settings`; pruebas de regresión en
      `test/patch.test.ts` (fallan sin el arreglo).
- [x] Pruebas: `services.test.ts`, `patch.test.ts`, `parseRichText` y plantilla de correo en `unit.test.ts`,
      `formatServicePrice` en la web y un E2E del panel (editar con vista previa, regla de precio, ocultar y
      reordenar). `npm run ci` en verde: 103 pruebas de API, 52 de web y 19 E2E.

### Fase 8 — Servicios: web pública ✅ (2026-12-07)

- [x] Navegación nueva (D-41): **Servicios online · Estudio · Beats · Sobre nosotros · Contacto**. «Productos» se
      añade en la Fase 9, cuando exista la tienda: un enlace a una página vacía sería un botón sin función.
      «Licencias» sale de la navegación principal y queda en el pie (y enlazada desde los beats y el carrito).
- [x] Páginas `/servicios-online` y `/estudio` (D-42), una sola página React (`ServicesPage`) con la categoría
      como parámetro:
      - **Online:** tarjetas anchas con precio, resumen, nota importante y el contenido completo en el
        desplegable «Ver qué incluye».
      - **Estudio:** los paquetes en columnas comparables con el contenido visible. Los servicios del estudio
        **sin contenido** (hoy «Horas adicionales») se muestran aparte, en una fila. La regla es de datos, no de
        nombres: el cliente decide desde el panel qué es paquete (con contenido) y qué es complemento.
      - Los destacados se marcan como «Recomendado» y llevan el botón principal.
- [x] Cada servicio tiene **«Consultar este servicio»** → `/contacto?servicio=<slug>`. **Ningún servicio tiene
      carrito ni pago.**
- [x] Bloque «Información importante antes de contratar» y cierre «¿Tienes un proyecto en mente?» al final de
      cada apartado (`ImportantInfo` y `ContactCta`, reutilizables en la portada de la Fase 10).
- [x] Contacto: selector de servicio opcional, agrupado por categoría y con el precio del elegido. `?servicio=`
      lo preselecciona y propone el asunto («Consulta: Doble»); un slug desconocido u oculto se ignora. Campo
      opcional «Instagram o teléfono».
- [x] SEO:
      - Metadatos de las dos páginas en `routeMeta.ts`, compartidos por React y el edge. La descripción sale del
        primer párrafo de la introducción.
      - JSON-LD `ItemList` de `Service`, con `Offer` solo cuando hay precio fijo.
      - Las páginas están en el sitemap.
      - `middleware.js` regenerado.
- [x] Pruebas:
      - API: sitemap.
      - Edge: metadatos y JSON-LD de servicios, incluido el fallo de la API.
      - Web: `ServiceCard`.
      - E2E: ver un servicio, desplegarlo, consultarlo y comprobar que el mensaje llega al panel con el servicio,
        el contacto alternativo y el filtro. Estudio en móvil. Un solo `h1` en las páginas nuevas.
      - Resultado: 103 pruebas de API, 55 de web y 22 E2E en verde.

### Fase 9 — Productos digitales con pago

Objetivo: vender drumkits y plantillas vocales con el mismo flujo seguro de pago y descarga que los beats.

- [ ] Migración de productos: tabla `products` con tipo (drumkit, plantilla vocal u otro), título, slug,
      descripción, lista de contenido, formato de entrega, requisitos y compatibilidad, condiciones de uso,
      precio, portada, demo de audio opcional (D-43), archivo entregable (ZIP, hasta 2 GB), estado (borrador,
      publicado, archivado) y destacado.
- [ ] **Generalizar pedidos, licencias emitidas y descargas** para dos tipos de artículo (licencia de beat o
      producto). La línea del pedido guarda la copia del producto: nombre, condiciones y precio. Se documenta en un
      ADR nuevo. Implica reconstruir tablas en la migración, algo asumible **solo mientras no haya ventas reales**:
      hay que comprobarlo en producción antes de aplicarla.
- [ ] Reglas: los productos no son exclusivos ni se reservan; no se puede comprar dos veces el mismo producto;
      para publicar hacen falta portada, precio y archivo.
- [ ] Checkout, webhook, reembolsos, disputas y reenvío de la entrega funcionan igual para productos.
- [ ] Correos (confirmación, entrega, aviso de venta, reembolso) con líneas de producto. Sin contrato PDF para
      productos: las condiciones van en la ficha, el correo y la cuenta (D-44).
- [ ] Carrito mixto (beats y productos en un mismo pago).
- [ ] Web: `/productos` y `/productos/:slug` con portada, demo de audio en el reproductor existente, contenido,
      requisitos, condiciones y «Añadir al carrito». «Mi cuenta» pasa a «Mis compras» con beats y productos.
- [ ] Panel: sección **Productos** (lista y editor, que reutilizan las piezas de subida de archivos de los beats);
      ventas y resumen con ambos tipos.
- [ ] SEO: JSON-LD `Product` con precio y disponibilidad; sitemap.
- [ ] Pruebas de API (compra, webhook, descarga, reembolso de productos y pedido mixto) y E2E de compra de un
      producto con pago real en modo de prueba.

### Fase 10 — Portada, beats en segundo plano y marca

- [ ] Portada nueva: presentación del estudio («Servicios musicales y producción», Palma de Mallorca y online),
      tres accesos (Servicios online, Estudio, Productos), productos destacados, beats destacados como sección
      secundaria y cierre «¿Tienes un proyecto en mente?» (D-45).
- [ ] Beats: siguen en `/beats` con su ficha, licencias y compra. Se añade un enlace a «Beats personalizados» («¿Buscas
      algo a medida?»). La página «Licencias» pasa a colgar de Beats.
- [ ] Marca MPR Beats: nombre en Ajustes, logo y colores si el cliente los facilita (D-17), textos de los correos
      y metadatos por defecto.
- [ ] Revisión completa en móvil y accesibilidad.

### Fase 11 — Documentación, pruebas y puesta en producción

- [ ] Actualizar la documentación técnica (01–13, ADR nuevos) y regenerar los PDF de entrega y el manual de usuario
      con capturas nuevas.
- [ ] `npm run ci` completo y despliegue (API y web).
- [ ] En producción: borrar los 5 beats de demostración y el voice tag de prueba, y cargar los productos y textos
      reales.
- [ ] Lista de puesta en marcha: Stripe en modo real, alias de correo verificado, páginas legales (D-22) y plan de
      Vercel apto para uso comercial.

## 4. Decisiones

Todas cerradas el 2026-12-07 ([07](07-decisiones-pendientes.md), D-35 a D-45): D-35 a D-37 las decidió el cliente
y de D-38 a D-45 se aceptó la propuesta por defecto.
