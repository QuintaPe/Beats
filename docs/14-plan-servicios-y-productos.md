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

### Fase 7 — Servicios: datos, API y panel

Objetivo: que el cliente pueda gestionar sus servicios y precios desde el panel, sin tocar código (D-40).

- [ ] Migración `0004_services.sql`: tabla `services` con categoría (`online` | `studio`), título, slug, precio en
      céntimos (opcional), texto del precio («por canción», «Consultar», «Presupuesto personalizado», «por hora
      adicional»), resumen, contenido, nota importante, «Ideal para», orden, destacado y activo.
- [ ] Formato del contenido: el mismo texto simple que ya usan las condiciones de las licencias, ampliado con
      subtítulos (`## ¿Qué incluye?`), listas con `-` y listas numeradas con `1.`. Un único renderizador
      compartido, sin dependencias nuevas.
- [ ] Carga inicial con los **9 servicios del texto del cliente** (contenido real, no de ejemplo), editables luego.
- [ ] Ajustes nuevos: introducción de la página de servicios, «Información importante» por apartado (online,
      presencial, productos) y texto de cierre.
- [ ] API pública: `GET /services` (por categoría) y `GET /services/:slug`. API del panel: alta, edición,
      ordenación, activar/desactivar y borrado.
- [ ] Contacto: campo opcional `serviceId`. El mensaje guarda una copia del nombre del servicio y el correo al
      administrador lo indica en el asunto. Campo opcional «Instagram o teléfono» (D-39).
- [ ] Panel: sección **Servicios** (lista por categoría con orden, editor con vista previa); la bandeja de
      mensajes muestra y filtra por servicio.
- [ ] Pruebas de API (validación, permisos, orden, contacto con servicio) y de los componentes nuevos.

### Fase 8 — Servicios: web pública

- [ ] Navegación nueva (D-41): **Servicios online · Estudio · Productos · Beats · Sobre nosotros · Contacto**.
- [ ] Páginas `/servicios-online` y `/estudio` (D-42). Cada servicio aparece como una tarjeta con precio visible y
      su contenido completo desplegable. Los paquetes de estudio se presentan en columnas comparables (como la
      página de licencias), con «Horas adicionales» aparte.
- [ ] Cada servicio tiene el botón **«Consultar este servicio»**, que lleva a `/contacto?servicio=<slug>` con el
      servicio seleccionado. **Ningún servicio tiene carrito ni pago.**
- [ ] Bloque «Información importante antes de contratar» al final de cada apartado.
- [ ] Contacto: selector de servicio (opcional) y el campo de contacto alternativo.
- [ ] SEO: metadatos en el edge, JSON-LD `Service` con su precio cuando lo hay, entradas en el sitemap.
- [ ] Accesibilidad y móvil, como el resto de la web. Pruebas E2E: ver un servicio, consultar y que el mensaje
      llegue al panel con el servicio.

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
