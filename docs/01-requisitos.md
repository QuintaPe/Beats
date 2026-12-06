# 01 — Análisis de requisitos

## 1. Objetivo

Negocio musical que vende instrumentales con licencias. Dos públicos:

- **Clientes** (artistas, cantantes, músicos): escuchan, filtran, compran licencias y descargan archivos.
- **Administrador** (productor/negocio): publica beats, configura licencias y precios, gestiona ventas y mensajes.

Debe ser una plataforma **real**: pagos reales, correos reales, descargas protegidas. Sin datos simulados
en funcionalidades productivas (solo se usará un *seed* de desarrollo claramente separado y opcional).

## 2. Actores y roles

| Rol | Descripción |
|---|---|
| Visitante | Navega, escucha previews, añade al carrito, envía formulario de contacto |
| Cliente (`customer`) | Lo anterior + compra, historial, descargas, licencias |
| Administrador (`admin`) | Acceso total al panel privado |

## 3. Catálogo de funcionalidades

### 3.1 Público
| ID | Funcionalidad | Prioridad |
|---|---|---|
| P-01 | Inicio: hero del productor, destacados, últimos lanzamientos, CTA al catálogo | Alta |
| P-02 | Catálogo con búsqueda por nombre | Alta |
| P-03 | Filtros: género, rango de BPM, tonalidad, (etiquetas) | Alta |
| P-04 | Ordenación: novedades, popularidad, (precio) | Alta |
| P-05 | Reproducción de preview desde la tarjeta/fila del catálogo | Alta |
| P-06 | Página individual del beat (portada, player, info, licencias, precios, comprar) | Alta |
| P-07 | Sobre nosotros | Media |
| P-08 | Contacto: formulario → correo al admin + confirmación al remitente + guardado en BD | Alta |
| P-09 | Indicador de disponibilidad (disponible / reservado / vendido en exclusiva) | Alta |
| P-10 | SEO: títulos, meta, Open Graph, sitemap, datos estructurados | Media |

### 3.2 Reproductor
| ID | Funcionalidad |
|---|---|
| R-01 | Play/pausa, barra de progreso con *seek*, tiempo actual/duración, volumen y mute |
| R-02 | Muestra el beat en reproducción (portada, título, enlace) |
| R-03 | Persistente entre páginas (vive en el layout raíz, no se desmonta al navegar) |
| R-04 | Solo reproduce **previews** (archivo distinto del original, con tag de voz y/o calidad reducida) |
| R-05 | Cola simple: siguiente/anterior dentro de la lista visible (opcional, a confirmar) |

### 3.3 Compras y licencias
| ID | Funcionalidad |
|---|---|
| C-01 | Tipos de licencia configurables (Basic, Premium, Unlimited, Exclusive…) con condiciones, precio por defecto y tipos de archivo entregables |
| C-02 | Precio por beat y licencia (sobrescribe el precio por defecto) |
| C-03 | Carrito (varios beats) y checkout con pasarela real |
| C-04 | Exclusividad: venta única, reserva atómica durante el pago, bloqueo de compras posteriores |
| C-05 | Comprobación de disponibilidad **siempre en backend** |
| C-06 | Tras el pago (vía webhook): registrar transacción, asociar cliente, emitir licencia, habilitar descargas, enviar correos |
| C-07 | Descargas solo con licencia válida, mediante URLs firmadas de corta duración |
| C-08 | Protección contra operaciones duplicadas (idempotencia de checkout y webhooks) |

### 3.4 Usuarios
| ID | Funcionalidad |
|---|---|
| U-01 | Registro (con correo de bienvenida) |
| U-02 | Inicio/cierre de sesión |
| U-03 | Recuperación de contraseña por correo (token de un solo uso con caducidad) |
| U-04 | Mi cuenta: compras, licencias adquiridas, descargas |
| U-05 | Verificación de correo (recomendado, a confirmar) |

### 3.5 Administración
| ID | Funcionalidad |
|---|---|
| A-01 | CRUD de beats: datos, género, etiquetas, BPM, tonalidad, estado (borrador/publicado/archivado), destacado |
| A-02 | Subida de portada, preview y archivos originales (MP3, WAV, stems) |
| A-03 | Configurar licencias disponibles y precios por beat |
| A-04 | CRUD de tipos de licencia: precio, condiciones, archivos asociados, exclusiva sí/no |
| A-05 | Ventas: listado, detalle, beat, licencia, comprador, estado del pago |
| A-06 | Mensajes de contacto: listado, detalle, marcar como leído |
| A-07 | Gestión de géneros y etiquetas |
| A-08 | Panel resumen (ventas del mes, beats más escuchados) — opcional |

### 3.6 Correos
Bienvenida · Recuperación de contraseña · Confirmación de compra · Entrega de instrumentales (enlaces de descarga) ·
Confirmación de contacto · Notificación al admin de nuevo contacto · Notificación al admin de nueva venta.

## 4. Requisitos no funcionales

- **Rendimiento:** catálogo paginado, imágenes en WebP/AVIF con tamaños múltiples, *lazy loading*,
  *code splitting* por ruta (el panel admin no se descarga para visitantes), previews MP3 128 kbps con `preload="none"`.
- **Accesibilidad:** WCAG 2.1 AA — contraste, foco visible, controles del reproductor con teclado y `aria-*`,
  formularios con etiquetas y errores anunciados.
- **Responsive:** mobile-first; reproductor fijo inferior compacto en móvil.
- **Seguridad:** ver [06-seguridad.md](06-seguridad.md).
- **Mantenibilidad:** módulos por funcionalidad, esquemas Zod compartidos, sin lógica duplicada.
- **Observabilidad:** logs estructurados, registro de errores y de eventos de pago.

## 5. Ambigüedades detectadas en el enunciado

1. "Que **productores** puedan publicar" (plural) vs. "presentación **del** productor" y solo roles admin/cliente.
   → ¿Tienda de un productor o *marketplace* multi-productor? Cambia el modelo de datos, los pagos (reparto) y los roles.
2. "Eliminar o archivar": con ventas asociadas no se puede borrar físicamente (historial). Propuesta: borrado
   físico solo si nunca se vendió; si no, archivado.
3. "Precio" en el catálogo: con varias licencias, se mostrará "desde X €" (precio mínimo disponible).
4. Qué pasa con las licencias no exclusivas ya vendidas cuando se vende la exclusiva (práctica habitual: siguen vigentes).
5. ¿Se bloquean las ventas no exclusivas mientras la exclusiva está en proceso de pago?

Todas se recogen como preguntas en [07-decisiones-pendientes.md](07-decisiones-pendientes.md).
