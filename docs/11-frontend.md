# 11 — Guía del frontend (`apps/web`)

Estado: **Fase 4 completada** (2026-12-06): web pública, panel, carrito, pago con Stripe, licencias y descargas en la cuenta y ventas en el panel.

## 1. Puesta en marcha en local

Requisitos: la API en marcha ([10-backend.md](10-backend.md)).

```bash
cp apps/web/.env.example apps/web/.env    # opcional: los valores por defecto sirven en local
npm run dev:api                           # terminal 1 → http://localhost:4000
npm run dev:web                           # terminal 2 → http://localhost:5173
```

En desarrollo Vite hace de proxy de `/api` y `/sitemap.xml` hacia la API, así que web y API comparten origen y la
cookie de sesión funciona sin configurar CORS. En la API, `APP_URL` debe ser `http://localhost:5173`.

| Script (en `apps/web`, o con `-w @beats/web` desde la raíz) | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo con recarga en caliente |
| `npm run build` | Typecheck + bundle de producción en `dist/` (incluye `robots.txt`) |
| `npm run preview` | Sirve `dist/` para revisarlo |
| `npm run typecheck` | Solo TypeScript |
| `npm test` | Pruebas (Vitest + jsdom + Testing Library) |

### Variables de entorno

Solo variables públicas `VITE_*`: **nunca** se pone un secreto en el frontend (acaban en el bundle).

| Variable | Por defecto | Uso |
|---|---|---|
| `VITE_API_URL` | `/api/v1` | Base de la API. En producción, `https://api.tudominio.com/api/v1` |
| `VITE_SITE_URL` | origen actual | URL canónica del sitio: `<link rel=canonical>`, Open Graph y `robots.txt` |
| `VITE_DEV_API_TARGET` | `http://localhost:4000` | Solo desarrollo: destino del proxy de Vite |

## 2. Estructura

```
apps/web/src/
├── main.tsx                 # fuentes, estilos globales y proveedores
├── app/
│   ├── router.tsx           # rutas (todas las páginas con React.lazy)
│   ├── queryClient.ts       # React Query: caché y política de reintentos
│   ├── RouteError.tsx       # error de ruta (incluye "hay una versión nueva" tras un despliegue)
│   └── layouts/             # PublicLayout (cabecera, pie, reproductor) y AdminLayout (barra lateral)
├── styles/                  # tokens.css (diseño) y global.css (reset y utilidades)
├── components/              # UI genérica: Button, Form, Feedback, Dialog, Toast, Pagination, Page, Icon
├── lib/                     # api (cliente tipado), format, useForm, seo
├── features/
│   ├── auth/session.tsx     # sesión actual, guards de ruta, logout
│   ├── site/                # ajustes públicos del sitio (nombre, textos, redes)
│   ├── player/              # reproductor persistente (PlayerProvider, PlayerBar, PlayButton, Waveform, MiniWave)
│   ├── catalog/             # consultas del catálogo, BeatRow/BeatList, BeatCard/BeatGrid, disponibilidad
│   ├── beat/                # LicenseCard (oferta y condiciones de una licencia)
│   ├── cart/                # carrito (localStorage, beats y productos), AddToCart/AddProductToCart, presupuesto, pedidos y compras
│   ├── products/            # consultas de la tienda y ProductCard/ProductGrid (demo en el reproductor)
│   ├── orders/              # estado de pedidos (OrderStatusBadge), «Compras y descargas» e historial de la cuenta
│   └── admin/               # consultas del panel, subida de archivos, formularios y piezas del panel
└── pages/                   # una página por ruta (públicas, auth/, admin/)
```

Regla: `components/` no sabe nada del negocio; `features/` agrupa lo de un dominio; `pages/` solo compone.

## 3. Rutas

| Ruta | Página | Acceso |
|---|---|---|
| `/` | Portada (D-45, textos fijos D-49): presentación del estudio, tres apartados (Servicios online, Estudio, Productos), productos (destacados primero), beats destacados con enlace a beats personalizados y «¿Tienes un proyecto en mente?» | Público |
| `/beats` | Catálogo con filtros (en la URL) y paginación; enlaza a Licencias y a beats personalizados | Público |
| `/beats/:slug` | Ficha del beat: preview con forma de onda, datos, etiquetas, licencias y condiciones | Público |
| `/productos` | Productos digitales agrupados por tipo, con textos editables, información importante y cierre de contacto | Público |
| `/productos/:slug` | Ficha del producto: portada, demo, precio, formato, tamaño, descripción, «Qué incluye», requisitos, condiciones y «Añadir al carrito» | Público |
| `/servicios-online` · `/estudio` | Servicios por categoría con precio y «Consultar este servicio» (sin pago); información importante y cierre de contacto | Público |
| `/licencias` · `/sobre-nosotros` · `/contacto` | Comparativa de licencias (cuelga de Beats: ruta «Beats / Licencias» y «Beats» marcado en el menú, D-50) · texto del productor · formulario (`?servicio=<slug>` preselecciona el servicio) | Público |
| `/entrar` · `/registro` | Login y registro (aceptan `?next=` interno) | Solo sin sesión |
| `/recuperar-contrasena` · `/restablecer-contrasena?token=` · `/verificar-email?token=` | Flujos por correo | Público |
| `/carrito` | Carrito con el presupuesto del servidor; pagar (con sesión) o iniciar sesión/registrarse (`?next=/carrito`). `?cancelado=` al volver de Stripe sin pagar | Público |
| `/compra/completada?pedido=` | Vuelta de Stripe: consulta el pedido hasta que el webhook lo confirma | Cliente |
| `/cuenta` | Pestañas (`?tab=`): Compras y descargas (beats y productos; en los productos, sus condiciones y sin contrato PDF) · Pedidos · Perfil (perfil, contraseña, verificación). `?aviso=` muestra avisos de enlaces caducados o licencias anuladas | Cliente |
| `/admin` … | Resumen, Servicios, Productos (lista, nuevo, editor), Beats (lista, nuevo, editor con disponibilidad), Ventas (lista y detalle con reembolso y reenvío), Licencias, Géneros y etiquetas, Mensajes, Usuarios, Correos, Ajustes | Admin |

Las URLs de los correos y de Stripe las genera también la API (`/verificar-email`, `/restablecer-contrasena`,
`/recuperar-contrasena`, `/admin/mensajes/:id`, `/admin/ventas/:id`, `/cuenta`, `/cuenta?aviso=…`, `/compra/completada`,
`/carrito?cancelado=`): si se renombran, hay que cambiarlas en los dos sitios.

Los guards (`RequireAuth`, `RedirectIfAuthenticated`) solo evitan pantallas inútiles: **la autorización real la hace
la API** en cada endpoint (`/admin/*` exige rol admin a nivel de router). `?next=` solo admite rutas internas
(`safeNext`) para evitar redirecciones abiertas.

## 4. Datos y estado

- **Estado del servidor con TanStack Query.** Claves: `['session']`, `['site-settings']`, `['catalog', …]`,
  `['licenses']`, `['services', categoría|'all']`, `['products', …]` (el panel las invalida al editar) y todo lo del panel bajo `['admin', …]` (se borra entero al cerrar sesión). No se reintentan los 4xx.
- **Estado de la interfaz en la URL** cuando debe poder compartirse o sobrevivir a una recarga: filtros y página del
  catálogo y de los listados del panel. En el catálogo, cambiar un filtro añade una entrada al historial (el botón
  atrás lo deshace); escribir en el buscador la reemplaza. Los parámetros se leen con el **mismo esquema Zod que usa
  la API** (`catalogQuerySchema`); los inválidos se descartan uno a uno en lugar de romper la página.
- **Cliente HTTP** (`lib/api.ts`): `fetch` con `credentials: 'include'` y la cabecera `X-Requested-With` que exige la
  protección CSRF de la API. Los errores se convierten en `ApiError` (`status`, `code`, `message`, `requestId`,
  `fieldErrors` para formularios y `detailMessages` para listas como "qué falta para publicar").
- **Formularios** (`lib/useForm.ts`): validan en cliente con los esquemas de `@beats/shared` y muestran en el mismo
  campo los errores que devuelva el servidor. Así las reglas no se duplican.
- **Importes**: se escriben en formato español y se envían en céntimos (`parseMoneyInput`: `29,99`, `29.99`, `1.299`,
  `1.299,50`).

## 5. Reproductor persistente

`PlayerProvider` envuelve al router con **un único `<audio>`**: la música sigue al navegar. Expone dos contextos
separados (estado y acciones / tiempo actual) para que el avance del tiempo no vuelva a renderizar toda la página.

- Solo reproduce la **preview** (`previewUrl`); los originales nunca llegan al navegador sin compra.
- Cola: la lista desde la que se pulsó play; al terminar pasa al siguiente.
- Volumen persistido en `localStorage`; integración con Media Session (teclas multimedia y pantalla de bloqueo).
- Una reproducción se cuenta (`POST /catalog/beats/:id/play`) tras 10 s de escucha real.
- También reproduce la **demo de un producto** (`productTrack`: `kind: 'product'`): enlaza a su ficha, muestra el tipo
  en lugar de BPM y tonalidad y no cuenta reproducciones.
- Accesible: botones con `aria-label` y `aria-pressed`, progreso y volumen como `input[type=range]`, forma de onda
  manejable con flechas.

## 6. Panel de administración

- **Beats:** lista con estado, preview, disponibilidad, escuchas y ventas. El editor reúne información, licencias y
  precios por beat, portada y originales, generación de la preview y publicación.
- **Subidas** (`features/admin/upload.ts`, ADR-0005): ticket a la API → `PUT` directo al bucket con barra de progreso
  → confirmación. Los archivos se validan antes con las mismas `UPLOAD_RULES` que la API. Las portadas se reducen a
  1400 px y se convierten a WebP en el navegador antes de subirlas.
  El bucket debe permitir CORS `PUT` desde el dominio de la web (ver [08](08-servicios-externos.md)).
- **Preview:** mientras está en `processing` el editor consulta el estado cada 2 s. Sin voice tag configurado, la
  API responde `NO_VOICE_TAG` y el panel enlaza a Ajustes.
- **Publicación:** la API calcula lo que falta (`publishProblems`) y el panel lo lista; publicar está deshabilitado
  hasta que no falte nada. Archivar/eliminar piden confirmación; eliminar solo aparece si el beat no tiene ventas.
- **Servicios** (`/admin/servicios`): tablas por categoría (online y presenciales) con precio, estado y orden
  (↑/↓ → `PUT /admin/services/order`). El editor separa precio (opcional) y texto del precio, y muestra la vista
  previa del contenido con el mismo componente que la web (`RichText`, formato de `parseRichText` en
  `@beats/shared`: `## ` subtítulo, `- ` lista, `1. ` pasos). «Textos de las páginas» edita las introducciones, la
  información importante y el cierre de contacto (claves de `site_settings`, `PUT` parcial).
- **Productos** (`/admin/productos`): listado con búsqueda, estado, precio y ventas; «Textos de la página» (intro,
  texto de drumkits y de plantillas, información importante). El editor (`/admin/productos/nuevo` y `/:id`) reúne la
  información (con el mismo formato de texto que los servicios), las tres ranuras de archivo con `FileSlot` (portada,
  demo MP3 opcional y ZIP) y la publicación con lo que falta. Los formularios de ajustes (Ajustes y los textos de
  Servicios y Productos) usan `useSettingsForm`, que parte de `settingsSubset` (el esquema de esos campos es
  estricto). El panel «Publicación» del beat y del producto es el mismo componente (`PublicationPanel`), y los
  buscadores de los listados comparten `useListSearch`.
- **Mensajes:** abrir uno sin leer lo marca como leído; "Responder" abre el cliente de correo (`mailto:`). Filtro por
  servicio; el servicio consultado aparece como etiqueta y, en el detalle, junto al contacto alternativo
  («Instagram o teléfono»). Si el servicio se borró, se conserva su nombre.
- **Resumen:** ingresos (con licencias y productos vendidos), clientes, beats, productos y mensajes; gráfico de reproducciones de 30 días (una sola serie, sin
  leyenda, tooltip por barra y tabla equivalente para lectores de pantalla) y los más escuchados.

## 7. Diseño

CSS Modules + tokens (ADR-0004). Identidad de MPR Beats (ADR-0015): lenguaje de panel de estudio (líneas de 1 px en
lugar de tarjetas flotantes, radios de 2–4 px, rótulos de sección tipo canal y cifras tabulares) sobre negro con matiz
verde, con un único acento, el **verde de la marca** (`--c-accent`), que funciona como un LED: reproducción, selección,
foco, disponible y la acción principal. El rojo REC queda para errores y el estudio presencial. **Archivo** (variable,
condensada en titulares y rótulos) para toda la interfaz; IBM Plex Mono la dejó con el rediseño (ADR-0015) y su
paquete se quitó en la limpieza del 2026-12-14 (solo queda en el contrato PDF, en la API). Fuentes autoalojadas con `@fontsource` (sin peticiones a terceros). Diseño responsive desde 360 px: en
móvil los filtros del catálogo se pliegan y la navegación pasa a un menú.

Piezas base del rediseño (fase a):
- **Tokens** (`styles/tokens.css`): `--c-inset` para displays y campos, `--c-accent-dim` (decorativo),
  `--font-display` y `--stretch-display` / `--stretch-heading` / `--stretch-label` para los anchos de Archivo.
- **Utilidades globales**: `.label`, `.mono` y `.tnum` (cifras tabulares), `.led` / `.led-on` (indicadores).
- **Componentes**: botones rectos en mayúsculas condensadas; `Badge` con LED cuadrado; `Section` con rótulo de canal opcional (`index="CH 01"`, oculto a lectores de pantalla) y
  línea hasta el enlace.

Reproductor, catálogo y ficha (fase b):
- **Formas de onda reales**: `Waveform` (interactiva, 200 picos de la ficha, con cabezal) y `MiniWave` (decorativa,
  `aria-hidden`, con los 48 `wavePeaks` del listado). Lo pendiente del beat en curso va en `--c-accent-dim` y lo
  reproducido en verde. Se quitaron las barras «ecualizador» animadas (`EqBars`): no reflejaban el audio; la fila que
  suena muestra un LED.
- **PlayButton**: tecla cuadrada con contorno, encendida en verde si es el beat en curso; al cargar parpadea el borde.
- **PlayerBar**: panel opaco (sin `backdrop-filter`), transporte de teclas unidas, contador de tiempo como display y la
  onda del beat bajo un `<input type="range">` transparente (sigue siendo el control accesible).
- **Catálogo** (`BeatRow`/`BeatList`): lista de pistas con columnas (nº/LED, ▶, título + género y etiquetas, BPM,
  tono, duración, onda desde 1080 px, precio) y cabecera de columnas decorativa; cada dato lleva texto oculto para
  lectores de pantalla. En móvil, BPM · tono · duración van en una línea bajo el título.
- **Ficha de beat**: carátula contenida, titular en cursiva negra condensada, specs como display (BPM en verde) y una
  «pletina» con la onda a todo el ancho y los tiempos.
- **Licencias** (`LicenseCard`): comparativa en columnas unidas con las mismas seis condiciones en todas (archivos,
  reproducciones, ventas, videoclips, radio/TV, exclusividad), alineadas fila a fila con CSS subgrid. Sigue siendo una
  lista (`<ul>`/`<li>`), así que en móvil cada licencia se apila con sus etiquetas.

Portada, cabecera y logo (fase c):
- **Portada**: titular en cursiva negra condensada (sin palabra resaltada ni espectro decorativo) y, a la derecha, una
  «hoja de sesión» con datos que ya da la web (ubicación, modalidad, paquetes, productos); ahí irá la foto del estudio
  cuando la haya (D-56). Los tres apartados son filas numeradas como canales («CH 01»…) con toda la fila como enlace;
  los beats destacados usan la misma lista de pistas que el catálogo.
- **Cabecera**: opaca (sin desenfoque), navegación en mayúsculas condensadas y marca de página activa a ras del borde.
  **Logotipo** de texto con la rotulación de la marca y un LED verde (sustituye a las cuatro barras); el **favicon** es
  una «M» en cursiva con el LED.
- **Bloque de contacto**: panel con filo verde a la izquierda en lugar del degradado.

Servicios, estudio y productos (fase d):
- **Servicios** (`ServiceCard`): tarifa en paneles unidos por líneas (sin huecos ni degradados), títulos en mayúsculas
  condensadas y precio en mono. El servicio destacado lleva un filo verde arriba y el rótulo «Recomendado» con LED (ya no
  es una insignia de tabla de precios). Avisos e «Información importante» como paneles hundidos.
- **Productos**: las tarjetas (estilos compartidos con `BeatCard`) tienen borde de panel que se enciende en verde al pasar
  o al sonar, sin zoom; el botón de demo siempre visible. La ficha comparte estilos con la de beat (titular, datos como
  display, demo).

Sobre nosotros: la historia de Ajustes (primer párrafo como entradilla) junto a una ficha del estudio con las redes
configuradas (`socialLinks()` de `features/site/useSiteSettings.ts`, compartida con el pie) y, debajo, los tres apartados
como canales enlazados. Los PDF de entrega (`docs/entrega/`) usan la misma tipografía (Archivo e IBM Plex Mono, desde
`node_modules`) y el verde de la marca oscurecido a `#17781f` para que contraste en papel.

Segunda pasada (2026-12-14):
- **Cuenta, acceso y compra:** las pantallas de acceso son un panel con filo verde y, en escritorio, una franja de marca
  con lo que da la cuenta (`pages/auth/AuthCard`). Carrito, biblioteca y pedidos son listas unidas por líneas; el
  resumen y la compra completada son recibos (líneas discontinuas, total en mono, LED «Pago confirmado»); un artículo no
  disponible lleva el filo rojo.
- **Panel:** logotipo con LED y rótulo «Panel», enlace activo con filo verde, títulos en mayúsculas condensadas,
  indicadores del resumen unidos como medidores y barras del gráfico segmentadas como un vúmetro.
- **404 y estados vacíos:** «Sin señal · Error 404» con una onda plana y salidas a inicio, beats y contacto; los estados
  vacíos son paneles hundidos (sin borde discontinuo).
- **Portada:** «Escucha ahora» encima de la hoja de sesión: el primer beat destacado, con su onda, suena sin bajar.
- **Filtros del catálogo:** frontal de equipo: módulos unidos por líneas, valores en mono y un LED que se enciende en
  los filtros activos (`data-on`).
- **Redes:** `og:image` es la imagen de 1200×630 que genera la API (ADR-0016), con tamaño y texto alternativo.
- **Rendimiento:** la cursiva de los titulares es una instancia estática recortada (11 KB en vez de ~100 KB de la
  variable; `src/assets/fonts`, generada con fonttools); el build precarga esa fuente y la Archivo latina
  (`preloadFonts` en `vite.config.ts`); el contenido reserva la altura de la pantalla mientras llega el código de la
  ruta (CLS de la portada: 0,22 → 0,003); productos y servicios esperan a los ajustes antes de pintar; la portada de la
  ficha se pide con prioridad alta y las miniaturas del panel en diferido. Medido en `vite preview`: LCP 0,2–0,4 s.

Revisión «menos equipo, más música» (2026-12-14, ADR-0015 § Revisión). Sustituye lo anterior donde choca:
- **Portada:** hero con el primer destacado como lanzamiento (portada grande, play y onda; su carátula desenfocada tiñe
  el fondo). Debajo, «Beats destacados» en una fila de 4 portadas (`BeatGrid shelf`, completada con `useCatalog` si hay
  menos de 4 destacados), los tres apartados como tarjetas y luego productos. Se quitan la hoja de sesión y los «CH».
- **Catálogo:** filas con miniatura de portada y el play encima (visible al pasar el ratón; siempre en táctil y en la
  que suena), ecualizador junto al título que suena, y un selector **Lista / Portadas** (`localStorage`
  `beats:catalog-view`). Filtros en una fila sencilla; el filtro activo pone su etiqueta en verde.
- **Ficha de beat y de producto:** cabecera teñida con la portada, carátula de 340 px con sombra, datos como cifras
  grandes con su nombre debajo, etiquetas en píldora y el reproductor con la onda en un panel redondeado.
- **Componentes:** `PlayButton` redondo y blanco (verde si suena); botones en píldora y sin mayúsculas; `.label`,
  `.mono` sin monoespaciada; `Section` sin `index` y con título en cursiva; tarjetas separadas en licencias, tarifas,
  Sobre nosotros y el bloque de contacto (este con un halo verde en lugar del filo lateral).
- **Acceso** (`pages/auth/AuthCard`): sin tarjeta. En escritorio la pantalla se parte en dos mitades a todo el ancho: a
  la izquierda, a sangre y alineada con el logo, una franja de marca decorativa (negro, la luz verde del estudio desde la
  esquina, una tira de luz en el borde y «MPR BEATS» en la cursiva de los flyers, en contorno, de fondo; debajo, lo que
  da la cuenta); a la derecha, el formulario directamente sobre el fondo. No usa portadas: el acceso es de la marca. En
  móvil solo queda el formulario, con un halo verde arriba. El marco es `components/SplitLayout`.
- **Contacto** (`pages/ContactPage`): página editorial, distinta del acceso a propósito. Banda superior con «Hablemos»
  en la cursiva de los flyers y, a la derecha, los datos del estudio (Palma de Mallorca, a distancia y las redes de
  Ajustes si hay alguna). Debajo, el formulario sin tarjeta en tres partes: «¿Qué necesitas?» (los servicios visibles
  como una rejilla de opciones iguales: radios reales agrupados por categoría, cada una con su nombre, su precio y un
  círculo de selección, más «Otra cosa / aún no lo sé» a todo el ancho;
  sustituye al desplegable «Servicio» y a los temas sueltos, que preguntaban lo mismo), «Tus datos» y «Tu mensaje». Al
  lado, el resumen «Tu consulta» (fijo al hacer scroll en escritorio), sin fondo y con filas separadas por líneas como
  los datos de la banda superior: servicio (con su categoría), precio en verde y por dónde respondemos. Elegir un servicio propone el asunto («Consulta: …»), que solo se reemplaza si el visitante
  no lo ha cambiado; `?servicio=<slug>` lo deja elegido. Todos los campos de contraseña
  (acceso, registro, restablecer y cambio en la cuenta) usan `PasswordInput` (`components/Form`), con un botón para
  mostrarla u ocultarla (`aria-pressed`).

Plan del rediseño: (a) tokens, tipografía y componentes base ✅; (b) reproductor, catálogo y ficha de beat ✅;
(c) portada, cabecera y logo ✅; (d) servicios, estudio y productos ✅. Pendiente de material del cliente: foto del
estudio (D-56) y logo original (D-57). Nada se dibuja como «audio» si no sale de datos
reales.

Accesibilidad: enlace "Saltar al contenido", foco visible, etiquetas asociadas a cada campo, errores con
`aria-describedby`/`role=alert`, diálogos nativos `<dialog>` (foco atrapado y Escape), avisos con `aria-live`.

## 8. SEO (ADR-0009, ADR-0012)

- Los textos SEO de cada ruta pública están en **`src/lib/routeMeta.ts`** (única fuente): `homeMeta`, `beatMeta`…
  y `headTags()`, que los convierte en etiquetas. Las páginas los pintan con `<Seo {...beatMeta(…)} />` (React 19 los
  sube al `<head>`) y el middleware del edge los inyecta en el HTML inicial.
- Cada página declara así su `<title>`, descripción, canonical y Open Graph.
  Las páginas privadas llevan `noindex`.
- La ficha del beat incluye JSON-LD `Product` con `AggregateOffer` (precio mínimo y máximo, disponibilidad).
- `/productos` lleva un `ItemList` de `Product` y cada ficha de producto un `Product` con `Offer` (precio, `InStock`).
- `robots.txt` se genera en el build (bloquea `/admin` y `/cuenta` y apunta al sitemap).
- `sitemap.xml` lo sirve **la API** (conoce los beats y productos publicados). En producción, el hosting del frontend debe
  reescribir `https://tudominio.com/sitemap.xml` → `https://api.tudominio.com/sitemap.xml` (en desarrollo lo hace el
  proxy de Vite).
- **Middleware de Vercel** (fuente en `src/edge/middleware.ts`, desplegado como `middleware.js` generado por
  `npm run build:middleware`; no se edita a mano, ADR-0012): para cada navegación pide los datos a la API e inyecta los
  metadatos de la ruta (las redes sociales no ejecutan JavaScript), responde 404 a rutas y beats inexistentes y añade
  las cabeceras de seguridad. Si la API falla, sirve la SPA tal cual. El `index.html` marca sus metadatos por defecto con
  `data-head`; `main.tsx` retira al arrancar los que vengan en el HTML (por defecto o del edge) para no duplicarlos.
  El código del edge se comprueba con `tsconfig.edge.json` (sin tipos del DOM); una prueba ejecuta además el `middleware.js`
  generado y `npm run ci` exige que esté al día.

## 9. Compra

- **Carrito** (`features/cart/cart.ts`): almacén externo (`useSyncExternalStore`) sobre `localStorage`, sincronizado
  entre pestañas. Guarda solo identificadores: `{kind: 'beat', beatId, licenseId}` (una licencia por beat) o
  `{kind: 'product', productId}` (una vez), máximo 20 artículos; las líneas guardadas antes de los productos (sin
  `kind`) se leen como beats. `cartKey` identifica cada línea. Todo lo que se muestra
  (títulos, precios, disponibilidad) viene de `POST /checkout/quote`, que señala por línea lo que ya no se puede comprar.
- **Ficha del producto:** «Añadir al carrito» o «En el carrito · Ver carrito».
- **Ficha del beat:** cada tarjeta de licencia tiene "Añadir al carrito", "Cambiar a esta licencia" o "En el carrito";
  si la licencia no se puede comprar ahora (reservada, vendida), el botón aparece deshabilitado.
- **Pagar:** `POST /checkout/session` con una `idempotencyKey` por contenido del carrito (un doble clic reutiliza la
  misma sesión) y redirección a Stripe. Si el servidor responde `CART_CHANGED`, el carrito muestra el presupuesto
  actualizado que viene en el error.
- **Vuelta de Stripe:** `/compra/completada` consulta el pedido cada 2 s (máx. 2 min); al confirmarse quita del carrito
  lo comprado (beats y productos). `/carrito?cancelado=` cancela el pedido para liberar la reserva al momento.
- **Descargas:** enlaces normales a la API (`/downloads/:grantId/:kind`); la cookie de sesión (`SameSite=Lax`) viaja en
  la navegación y la API redirige a la URL firmada del bucket. Sin JavaScript de por medio.

## 10. Pruebas y verificación

`npm test` (59 pruebas): formateadores (incluido el análisis de importes en formato español), cliente de la API
(cabeceras, 204, errores y fallos de red), `useForm` (validación compartida, errores del servidor), validación de
subidas, `settingsSubset`, carrito (una licencia por beat, productos una vez, límite, carritos antiguos sin `kind`,
datos corruptos, sincronización entre pestañas), tarjetas de servicio y metadatos del edge (beats, servicios y
productos).

La Fase 3 se verificó además en un navegador real (Chromium + Playwright, fuera del repositorio) contra la API
compilada con una base de datos desechable: navegación pública, reproducción continua al cambiar de página, filtros
en la URL y botón atrás, contacto, registro, cuenta, bloqueo del panel a clientes, login de admin, ajustes reflejados
en la web, etiquetas, mensajes, precios y errores de publicación, en escritorio y móvil, sin errores en consola.
La Fase 4 se verificó igual: carrito anónimo (añadir, cambiar licencia, total), registro con vuelta al carrito, error
controlado de Stripe con liberación de la reserva, venta confirmada por un webhook firmado contra el servidor real,
página de compra completada, descargas (302 a URL firmada) y contrato PDF, aviso de enlace caducado, beat reservado
con compra bloqueada, ventas en el panel (reenvío, validación y error del reembolso) y liberación de una reserva, en
escritorio y móvil, sin errores en consola. Lo único no ejercitado en local es la página de pago de Stripe, que
requiere claves de test reales (ver [08 §Stripe](08-servicios-externos.md#stripe)).
Desde la Fase 5 estos flujos son pruebas E2E automatizadas en el repositorio ([13](13-pruebas.md)).

## 11. Despliegue

En Vercel (D-32): ver [12 §6](12-despliegue.md#6-web-vercel). `vercel.json` cubre el *fallback* de la SPA y la caché
inmutable de `/assets`; `middleware.js`, los metadatos, los 404, `/sitemap.xml` y las cabeceras de seguridad.

**CSP** (`src/edge/securityHeaders.ts`, la misma en `vite preview` para que los E2E la ejerciten): `script-src 'self'`;
imágenes y audio solo del propio sitio, de `VITE_ASSETS_URL` (CDN o `/media` de la API) y del almacenamiento al que
redirige `/media`; conexiones a la API y al almacenamiento (`VITE_UPLOAD_ORIGINS`, subidas del panel); `frame-ancestors 'none'`. `style-src` admite `'unsafe-inline'` por los estilos en línea de React.

## 12. Rendimiento y accesibilidad

- Cada página se carga bajo demanda (`lazy`); React va en un chunk propio y los assets llevan hash con caché de un año.
  Carga inicial ≈ 120 kB gzip (React 100 + app 16). `@beats/shared` declara `sideEffects: false`, así Zod solo se
  descarga en las páginas con formularios.
- Imágenes con `loading="lazy"` y dimensiones o `aspect-ratio` reservados (sin saltos de diseño).
- Contraste: texto ≥ 4,5:1 sobre todas las superficies (`--c-text-faint` incluido); contorno de los controles 3:1
  (`--c-border-control`). Foco visible con anillo propio y un `outline` transparente que el modo de alto contraste
  (`forced-colors`) hace visible.

- **Sobre nosotros** (`pages/AboutPage`): cuenta la historia del estudio con actitud y no repite la portada (sin
  portadas de beats ni «Qué hacemos»). Titular enorme en dos golpes («Aquí no se hacen demos. / Se hacen temas.», el
  segundo en verde), cifras grandes, «Cómo llegamos hasta aquí» por años (año enorme en contorno, «Hoy» relleno en verde), una frase a todo el ancho, «Nuestras
  reglas» (01–03 en contorno verde) y el bloque de contacto. Los textos están en `features/about/story.ts` y **son
  provisionales e inventados** (fechas, cifras e historia): hay que cambiarlos por los reales antes de publicar. La
  entradilla es también la descripción para buscadores (D-61: ya no se edita en Ajustes). La fila de 4 portadas de la
  portada pasó a `features/catalog/useBeatShelf`.
- **Catálogo** (`pages/CatalogPage`): cabecera propia con titular de flyer («Beats / listos para grabar», la segunda
  parte en verde), cuántos estilos hay, enlace a encargar un beat a medida y el botón «Reproducir todo» (suena la
  página actual de resultados en orden, con siguiente/anterior). Los géneros pasan del desplegable a pestañas en
  píldora con su número de beats, en una barra que se queda fija bajo la cabecera al bajar (se desliza en horizontal
  si no caben); volver a pulsar el género activo lo quita. Tonalidad, BPM, orden y «Solo disponibles» siguen debajo
  del buscador.
  Debajo, el buscador y los filtros van en una sola fila de píldoras compactas con la etiqueta dentro («Tono», «BPM
  40–300», «Orden», «Solo disponibles» como interruptor); la activa se enmarca en verde (en móvil se despliegan con
  «Filtros»). El total se muestra en grande («5 beats de Trap»). Las filas de la lista son más grandes (portada de
  56px con sombra, título mayor, género en píldora, separadores) y el precio es una píldora que se enciende en verde
  al pasar por la fila.
- **Productos** (`pages/ProductsPage`): cabecera de flyer («El arsenal / del estudio», la segunda parte en verde) con
  la introducción de Ajustes y, a la derecha, las portadas de hasta 3 productos en abanico (la de delante con nombre y
  precio, enlazada a su ficha; se abren al pasar el ratón) o, si aún no hay productos, un pack de ejemplo
  («Drumkit.zip» con sus carpetas y una onda decorativa). Debajo, accesos a cada grupo (si hay más de uno) y una fila
  con lo que incluye toda compra
  (descarga al momento, disponible en la cuenta, WAV y plantillas para FL Studio). Cada grupo tiene una cabecera
  (título grande a la izquierda; a la derecha su texto de Ajustes, con los subtítulos en verde y las listas como
  etiquetas en fila: 808s, Kicks…) y debajo los productos a todo el ancho en el escaparate
  (`ProductShowcase`): tarjeta grande con portada y demo, tipo, título, resumen, precio y «Ver producto»; toda la
  tarjeta enlaza a la ficha. La portada de la web sigue usando las tarjetas pequeñas (`ProductGrid`).
- **Información importante** (`ImportantInfo`, en productos y servicios): sin caja; bajo una línea verde, el título en
  la cursiva de los flyers a la izquierda y la lista a la derecha.
- **Servicios online y Estudio** (`pages/ServicesPage`): cabecera propia con titular de flyer en dos golpes
  («Servicios / online», «Estudio / de grabación», el segundo en verde), la introducción de Ajustes y, a la derecha,
  «cómo funciona» en cuatro pasos numerados en contorno verde (textos fijos en `HERO`). En las tarjetas, el título y el
  precio van en la cursiva de los flyers.
- **Ficha de beat** (`pages/BeatPage`): en la cabecera, junto a los datos, «Comprar licencia» (baja a las licencias) y
  el precio mínimo en grande; el fondo teñido por la portada se desvanece antes de acabar la cabecera. La sección pasa
  a «Elige tu licencia», con enlace a comparar licencias. Al final, «Más {género}» (o «Más beats» si hay menos de dos
  del mismo género): 4 portadas sin el beat actual.
- **Tarjetas de licencia** (`LicenseCard`, ficha y `/licencias`): nombre y precio en la cursiva de los flyers; cada
  condición en una sola línea (etiqueta a la izquierda, valor a la derecha), «Ilimitad…» y «Sí» en verde con check y
  «No» tenue con aspa. Las etiquetas se acortan («Ventas», «Radio y TV», «Exclusiva»).
- `Section` pone su `id` en la propia sección (antes solo en el título), con margen para la cabecera fija: los
  enlaces con `#id` llegan a la sección.
- **Ficha de producto** (`pages/ProductPage`, estilos propios en `ProductPage.module.css` sobre la base de la ficha de
  beat): «Descarga inmediata» en verde sobre el título; datos (tipo, formato, tamaño) y, en una fila, el precio en
  grande y «Añadir al carrito»; debajo, pago con Stripe y descarga desde la cuenta. La demo se escucha desde la
  portada (botón grande en el centro con «Escuchar demo»). Descripción, «Qué incluye» y requisitos van en columnas
  bajo una línea verde; si «Qué incluye» es una lista de cantidades («20 kicks»), cada una sale en grande con el total
  en verde; si no, la lista va como etiquetas. Las condiciones de uso, plegadas. Después, «Así de fácil»: los tres
  pasos de la compra (carrito, pago con Stripe, descarga al momento). Al final, «Más del arsenal» con otros productos
  (si los hay).
- **Licencias** (`pages/LicensesPage`): cabecera «Tu beat, / tus reglas» con, a la derecha, una guía rápida (cada
  licencia con su descripción y precio, enlazada a su tarjeta, que se marca en verde al llegar). Debajo, «Compara» con
  las tarjetas (aviso de precios orientativos), «Dudas» (cuatro preguntas plegables sobre precio, exclusividad,
  entrega y condiciones, en dos columnas) y un cierre «Ahora, encuentra tu beat» hacia el catálogo. `LicenseCard`
  acepta `id`.
- **Carrito** (`pages/CartPage`): cabecera de flyer «Carrito» con el número de artículos en un círculo verde. Cada
  línea lleva portada de 88 px con sombra, título en cursiva de la marca, la licencia como etiqueta (verde si es
  exclusiva), los formatos y el precio en grande. Debajo, enlaces para seguir comprando (beats y productos). El resumen
  es un panel con halo verde: total en grande («N artículos · IVA incluido»), botón de pago y lo que pasa al pagar
  (Stripe, descarga al momento, recibo por correo). Nuevo icono `arrowLeft`.
- **Compra completada** (`pages/PurchaseCompletePage`): con el pago confirmado, la cabecera dice «Ya es tuyo» con el
  número de pedido encima y una etiqueta verde «Pago confirmado»; el recibo va en filas (título en cursiva, licencia,
  precio), el total pagado en grande y los botones «Ir a mis descargas» y «Seguir escuchando». Los demás estados
  (confirmando, reembolso, sin completar) mantienen sus mensajes bajo la cabecera «Tu compra».
- **Cuenta** (`pages/AccountPage`): cabecera de flyer con el nombre del artista en grande, el correo, la etiqueta
  «Verificado» y la fecha de alta; a la derecha, desde la primera compra, las cifras (compras, pedidos e «Invertido en
  tu música» en verde) y «Cerrar sesión». Pestañas grandes en la cursiva de la marca (mismos nombres). En «Compras y
  descargas» (`features/orders/AccountLibrary`) cada compra lleva portada de 112 px, título en cursiva y la licencia
  como etiqueta (verde si es exclusiva); los pedidos son paneles con el total en grande; perfil y contraseña van en dos
  paneles lado a lado en escritorio. «Ver contrato (PDF)» abre el contrato en un modal (`LicensePdfDialog`): se pide
  con `fetch` y se muestra desde una URL `blob:` en un iframe (la API lo sirve como adjunto y no se deja enmarcar),
  con «Descargar» arriba; sin visor de PDF integrado (Chrome en Android) ofrece abrirlo en otra pestaña. En las
  pruebas E2E el visor sale recortado por la emulación de viewport de Playwright; en un navegador real encaja.
- **Página principal** (`pages/HomePage`, revisión de tono): el título mantiene su texto («Servicios musicales y
  producción», lo buscan las pruebas) con «y producción» en verde en su propia línea; entrada más segura. Bajo la
  portada, una franja de garantías sin cifras inventadas (mezcla y master incluidos en el estudio, trabajo a
  distancia, descarga inmediata, pago con Stripe). «¿Qué necesitas?» numera los tres apartados 01–03 en contorno
  verde, con títulos más grandes y un halo verde al pasar por encima. Con uno o dos productos, la sección de productos
  usa `ProductShowcase` en lugar de la rejilla.
- **404** (`pages/NotFoundPage`): sin la onda plana de «sin señal» (estética de aparato). Un «404» gigante en contorno
  verde junto al titular «Este tema / no está en la lista», el motivo (por defecto «La página no existe o se ha
  movido.», o el `what` de la ficha de beat o producto) y salidas a inicio, beats y contacto. Debajo, «Mientras tanto,
  dale al play» con la fila de beats de la portada (`useBeatShelf`), si hay.
- **Contacto, ajuste de coherencia:** el titular pasa a «Hablemos / de tu música» (segunda línea en verde); las tres
  partes del formulario llevan número 01–03 en contorno verde y título en mayúsculas cursivas, como los pasos de
  Estudio y Servicios online; las opciones de servicio son paneles rellenos sin borde (la elegida, con filo verde) y
  los grupos se rotulan en verde; «Tu consulta» es un panel con halo verde, como el total del carrito, con el precio
  en la cursiva de la marca.
- **Panel, base y Resumen** (`app/layouts/AdminLayout`, `features/admin/admin.module.css`, `pages/admin/DashboardPage`):
  sin estética de aparato. Títulos de pantalla y de panel en la cursiva de la marca, en mayúsculas; paneles y tablas
  rellenos y redondeados sin borde; cabeceras de tabla en la letra normal (no mono). Barra lateral con el rótulo
  «Panel» en píldora verde y enlaces redondeados. En el Resumen, las cifras van en paneles sueltos (ingresos con halo
  verde) con el número en la cursiva de la marca; las barras de reproducciones son lisas (no segmentadas como un
  vúmetro) y los rankings llevan el puesto 01, 02… en contorno verde.
- **Etiquetas, avisos y estados vacíos** (`components/Feedback`): las etiquetas (`Badge`) son píldoras en la letra
  normal, sin borde ni espaciado de máquina, y el punto de estado es redondo (antes un «LED» cuadrado); los avisos
  (`Alert`) y los estados vacíos van sin borde y redondeados. Afecta a la web y al panel.
- **Panel · Servicios** (`pages/admin/ServicesAdminPage`): las dos tablas (online y presenciales) comparten anchos de
  columna (`colgroup` + `table-layout: fixed`, clase `.fixed`) para quedar alineadas. En los formularios del panel,
  `.formGrid` alinea arriba (un campo con ayuda ya no estira a sus vecinos de fila).
- **Panel · Productos** (`pages/admin/ProductEditPage`): en «Publicación», precio y ventas en grande (`.figures`) y
  «Eliminar» aparte, al pie del panel con su condición (`.danger`). La columna lateral (publicación y archivos) es
  fija al hacer scroll en escritorio (`.aside`). Las tarjetas de archivos (`FileSlot`) son rellenas, sin borde
  (también en la ficha de beat). El listado no necesitó cambios propios.
- **Panel · Beats** (`pages/admin/BeatEditPage`, `features/admin/BeatInfoForm`): en «Publicación», escuchas, ventas y
  «desde» en grande (`.figures`) y «Eliminar» aparte al pie (`.danger`), como en productos. Género, BPM y tonalidad
  en una sola fila (`.formGrid3`). En «Licencias y precios», la exclusiva lleva la etiqueta «Exclusiva». Las columnas
  de la ficha usan `.stack` (sin fijar al hacer scroll, porque la lateral es más alta que la pantalla). El listado y
  «Nuevo beat» no necesitaron cambios propios.
- **Panel · Ventas** (`pages/admin/SaleDetailPage`): en el detalle, el total va en grande en la cursiva de la marca
  (fila `.totalRow`) y los importes en negrita con cifras tabulares (no mono); una tabla dentro de un panel ya no
  repite su fondo ni sus esquinas. El listado no necesitó cambios propios.
- **Panel · Licencias** (`pages/admin/LicensesAdminPage`): en el formulario, las casillas («Archivos incluidos» y
  radio/exclusiva/activa) van en fila con aire entre opciones (`.checks`) y el rótulo del grupo como el de un campo
  (`.groupLabel`). En la tabla, los archivos usan las etiquetas cortas de la web («MP3 · WAV · Stems»), no el tipo en
  mayúsculas.
- **Panel · Géneros y etiquetas** (`pages/admin/TaxonomyPage`): plurales correctos («1 beat», «2 beats», también en el
  aviso al eliminar) y «Todavía no hay ninguna» para etiquetas. Arreglo general en `Button`: el icono no se encoge
  cuando el botón va apretado en una fila (el «+» de «Añadir» se quedaba en un punto).
- **Panel · Mensajes** (`pages/admin/MessagesPage`, `MessageDetailPage`): en la bandeja, los no leídos llevan un punto
  verde y el remitente en negrita (antes, un filo verde pegado al borde) y los archivados salen atenuados con la
  etiqueta «Archivado». En el detalle, el mensaje y sus acciones a la izquierda y un panel «Remitente» a la derecha
  (nombre, correo, Instagram o teléfono, servicio) en filas etiqueta / valor (`.facts`), en lugar de todo en una
  línea gris bajo el asunto.
- **Panel · Usuarios** (`pages/admin/UsersPage`): la etiqueta de rol «Admin» va en azul (`info`) para no confundirse
  con el estado «Verificado» en verde. El resto ya encajaba con la base nueva. Cada cliente tiene «Desactivar» /
  «Reactivar» y un botón de papelera para eliminarlo, con confirmación que explica qué pasa si tiene compras (D-60);
  sin acciones en administradores, la propia cuenta ni cuentas ya eliminadas (estado «Eliminado»).
- **Panel · Correos enviados** (`pages/admin/EmailsPage`): bajo el asunto (en negrita) sale el nombre legible de la
  plantilla («Confirmación de pedido», «Entrega de licencias»…) en lugar del identificador en mono. Los nombres viven en
  `features/admin/emailLabels.ts`, compartido con el detalle de una venta (que antes tenía su propia lista, incompleta).
- **Panel · Ajustes** (`pages/admin/SettingsPage`): solo el nombre artístico, las redes sociales y el voice tag. La
  descripción de la portada y el título y texto de «Sobre nosotros» se quitaron (D-61): la web usa textos fijos.
  «Redes sociales» queda separada por una línea (`.subsection`) en vez de un simple margen.
- **Transiciones entre páginas** ([ADR-0017](adr/0017-transiciones-entre-paginas.md)): todas las navegaciones que
  cambian de ruta usan View Transitions (fundido con un leve desplazamiento hacia arriba), activadas en un solo sitio
  (`lib/viewTransitions.ts`, llamado desde `app/router.tsx`). Cabecera, barra lateral del panel, reproductor y avisos
  se quedan quietos; los filtros (solo cambian `?…`) no animan; con «reducir movimiento», nada.
- **Scroll al abrir una página** (`lib/scrollKey.ts`, en los dos layouts): React Router guarda la posición de cada página
  con la clave de su entrada del historial, pero a toda página abierta con una carga completa le da la misma clave
  («default»). Si se escribía otra dirección en la misma pestaña, la página nueva se abría a la altura de la anterior.
  Ahora, en ese caso, la clave es la ruta.
