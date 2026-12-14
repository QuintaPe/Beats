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
      `CHECK` de `media_assets` lo sigue admitiendo; en la Fase 9 se reutilizó para el archivo de los productos.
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
      añadió en la Fase 9, con la tienda: un enlace a una página vacía habría sido un botón sin función.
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

### Fase 9 — Productos digitales con pago ✅ (2026-12-08)

Objetivo: vender drumkits y plantillas vocales con el mismo flujo seguro de pago y descarga que los beats.
Decisiones: modelo unificado (D-46, [ADR-0014](adr/0014-pedidos-con-beats-y-productos.md)); la migración se aplica
sabiendo que en producción solo hay pedidos de prueba (D-47).

- [x] Migración `0005_products.sql`: tabla `products` (tipo, título, slug, resumen, descripción, «Qué incluye»,
      formato de entrega, requisitos, condiciones de uso, precio, portada, demo opcional, archivo, estado,
      destacado y ventas) y los textos de la página de productos con la redacción del cliente. No crea productos.
- [x] **Pedidos, licencias emitidas y descargas generalizados** (`kind` = `beat` | `product`). La línea del pedido
      copia título, tipo, condiciones y precio. Reconstruir tablas referenciadas exige rehacer la cadena completa
      `order_items ← license_grants ← downloads` dentro de la transacción; lo verifica una prueba que migra datos
      de venta reales ([03](03-base-de-datos.md#migraciones)).
- [x] Archivos: la demo es un asset `preview` (público, MP3 30 MB) y el archivo un `document` (privado, ZIP 2 GB),
      tipos que `media_assets` ya admitía. Sustituir el archivo borra el anterior y los compradores descargan el
      nuevo.
- [x] Reglas: sin exclusividad ni reservas; un producto no se compra dos veces (comprobación + índice único);
      publicar exige portada, archivo y precio > 0; con ventas no se borra (se archiva) y archivado sigue
      descargándose.
- [x] Checkout, webhook, pago duplicado (reembolso automático), reembolsos, disputas y reenvío de la entrega
      funcionan igual. Correo de entrega con el archivo y las **condiciones de uso** del producto; **sin contrato
      PDF** (D-44). Resumen del panel con productos (publicados, ingresos y más vendidos).
- [x] Carrito mixto: beats y productos en un mismo pago. Los carritos guardados antes (sin `kind`) se siguen
      leyendo como beats, en la web y en la API.
- [x] Web:
      - `/productos` agrupada por tipo (Drumkits, Plantillas vocales, Otros) con la introducción, el texto de cada
        grupo, «Información importante» y el cierre de contacto; tarjetas con demo en el reproductor existente.
      - `/productos/:slug` con portada, demo, precio, formato, tamaño, descripción, «Qué incluye», requisitos,
        condiciones y «Añadir al carrito».
      - Navegación: Servicios online · Estudio · **Productos** · Beats · Sobre nosotros · Contacto (D-41).
      - La pestaña de la cuenta pasa a «Compras y descargas» (beats y productos, con sus condiciones); el contador
        del carrito habla de «artículos».
- [x] Panel: sección **Productos** (listado con búsqueda y estado, editor con `FileSlot` para portada, demo y
      archivo, publicación con lo que falta, «Textos de la página»); la ficha de una venta enlaza a cada beat o
      producto.
- [x] SEO: JSON-LD `ItemList` de `Product` en `/productos` y `Product` con `Offer` (precio y `InStock`) en cada
      ficha; productos en el sitemap; `middleware.js` regenerado.
- [x] **Correcciones encontradas al probar:**
      - «Textos de la página» (servicios y productos) fallaba al abrirse: el esquema de los textos es estricto y
        recibía todos los ajustes. Nuevo `settingsSubset`, con prueba.
      - Cerrar sesión desde la cuenta a veces acababa en `/entrar` en lugar de la portada (la ruta protegida veía
        la sesión vacía antes de navegar). `useLogout` navega primero y vacía la sesión después.
- [x] Pruebas: migración con datos reales (`migration-0005.test.ts`), `products.test.ts` (panel, catálogo,
      compra mixta, correo, descargas, ya comprado, archivado, reembolso y pago duplicado), carrito, metadatos en
      el edge y E2E de compra de un producto (con Stripe real si hay `E2E_STRIPE_SECRET_KEY`) y del editor del
      panel. Resultado: 112 pruebas de API, 58 de web y 24 E2E en verde.

### Fase 10 — Portada, beats en segundo plano y marca ✅ (2026-12-08)

Decisiones: logotipo de texto mientras no haya logo (D-48), textos de la portada fijos en el código (D-49) y
`/licencias` sin cambio de dirección (D-50).

- [x] **Portada nueva** en el orden de D-45:
      - Presentación: «Servicios musicales y producción», Palma de Mallorca y online, con accesos a Servicios
        online y al estudio.
      - «¿Qué necesitas?»: tres tarjetas enlazadas (Servicios online, Estudio en Palma, Productos digitales).
      - Productos (los destacados primero, hasta 4) y beats destacados como sección secundaria, con «¿Buscas algo
        a medida? Encarga un beat personalizado».
      - Cierre «¿Tienes un proyecto en mente?» (el mismo bloque editable de las páginas de servicios).
      - Salen de la portada «Últimos lanzamientos», el resumen de «Sobre nosotros» y la tira de licencias; el
        endpoint `GET /catalog/beats/latest`, que solo usaba la portada, se elimina.
- [x] **Beats en segundo plano:** el catálogo enlaza a Licencias y a beats personalizados; Licencias muestra la
      ruta «Beats / Licencias» y el menú marca «Beats» en esa página. La URL `/licencias` no cambia.
- [x] **Marca MPR Beats:**
      - Nombre por defecto `DEFAULT_SITE_NAME` = «MPR Beats» en `@beats/shared` (API, correos, PDF y web usan el
        mismo). La migración `0006_brand.sql` cambia el nombre guardado solo si sigue siendo el genérico.
      - Metadatos: título de la portada «Servicios musicales y producción · MPR Beats»; descripción desde Ajustes
        («Descripción de la portada», antes «Eslogan») o, si está vacía, una de los servicios. `index.html` con
        los metadatos por defecto de la marca.
      - Logotipo de texto con el símbolo de barras y favicon a juego. Correos de reembolso con «compras» en lugar
        de solo «licencias».
- [x] **Revisión en móvil (390 px) y escritorio (1366 px)** de portada, productos, ficha de producto, catálogo y
      licencias: sin desbordamiento horizontal ni errores en consola. Corregido al revisar: los enlaces de las tres
      tarjetas no quedaban alineados abajo. Accesibilidad: un `h1` por página, títulos de sección `h2` y de tarjeta
      `h3`, tarjetas enteras clicables con un único enlace (sin enlaces duplicados para lectores de pantalla).
- [x] Pruebas: migración 0006, metadatos de la portada en el edge, E2E de la portada (orden de secciones, título,
      accesos) y de Licencias bajo Beats. Resultado: 113 pruebas de API, 59 de web y 24 E2E en verde.

### Fase 11 — Documentación, pruebas y puesta en producción (en curso)

- [x] Documentación técnica (01–14 y ADR) al día en cada fase.
- [x] **PDF de entrega regenerados** con capturas nuevas (2026-12-08): «MPR Beats - Manual de usuario.pdf» (67 págs.)
      y «MPR Beats - Documentación de entrega.pdf» (34 págs.). Sus fuentes estaban en archivos temporales y se
      perdieron; se reconstruyeron desde el historial y ahora viven en [`docs/entrega/`](entrega/README.md) con
      `npm run docs:pdf` (D-51), que sintetiza el material de ejemplo, levanta un entorno local, hace las capturas y
      genera los PDF. Contenido nuevo: servicios online, estudio, productos (web y panel), compra mixta, cuenta con
      productos, consultas de servicios en Mensajes, marca MPR Beats y anexos de datos y API actualizados.
- [x] **API desplegada** en producción (2026-12-08, `70ed9c2`): copia previa de la BD; migraciones 0004–0006
      aplicadas al arrancar; ventas de prueba conservadas (2 pedidos, 1 licencia, 0 errores de claves foráneas);
      `/health`, `/services` (9), `/products` y `/site/settings` («MPR Beats») responden. La web ya estaba en la
      misma versión en Vercel.
- [ ] `npm run ci` completo con `apps/web/middleware.js` incluido en el commit.
- [ ] En producción: borrar los 5 beats de demostración y el voice tag de prueba, y cargar los productos y textos
      reales (los hace el cliente desde el panel).
- [ ] Lista de puesta en marcha (cap. 11 de la documentación de entrega): Stripe en modo real, alias de correo
      verificado, páginas legales (D-22), plan de Vercel apto para uso comercial, copia diaria de la BD programada,
      versiones en B2 y monitor de `/health`. Las condiciones iniciales de las licencias citan «[Productor]»:
      sustituirlo por «MPR Beats».

## 4. Decisiones

Todas cerradas el 2026-12-07 ([07](07-decisiones-pendientes.md), D-35 a D-45): D-35 a D-37 las decidió el cliente
y de D-38 a D-45 se aceptó la propuesta por defecto.
