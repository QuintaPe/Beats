# 05 — Compras, licencias y descargas

La parte más crítica del sistema. Regla de oro: **el frontend solo muestra; el backend decide.**

Desde la Fase 9 un pedido puede mezclar **licencias de beats** y **productos digitales** (drumkits, plantillas
vocales…). Todo lo de este documento vale para ambos salvo lo que se indica en el §9 (ADR-0014).

## 1. Modelo de licencias

- **Tipo de licencia** (`licenses`): nombre, condiciones, precio por defecto, si es exclusiva, tipos de archivo
  entregados (`license_file_types`) y límites de uso (streams, ventas, videoclips, radio).
- **Oferta por beat** (`beat_licenses`): qué licencias se ofrecen para cada beat y a qué precio.
- **Archivos del beat** (`beat_files`): MP3/WAV/stems originales en almacenamiento privado.
- **Entrega** = archivos del beat cuyo tipo está incluido en la licencia comprada.

Ejemplo de configuración típica (editable desde el panel):

| Licencia | Archivos | Exclusiva | Límites orientativos |
|---|---|---|---|
| Basic | MP3 | No | 50k streams, 2k ventas, 1 videoclip |
| Premium | MP3 + WAV | No | 500k streams, 10k ventas |
| Unlimited | MP3 + WAV + stems | No | Ilimitado |
| Exclusive | MP3 + WAV + stems | **Sí** | Ilimitado; el beat se retira de la venta |

## 2. Estados de disponibilidad del beat

```
             reserva (checkout con exclusiva)
 available ───────────────────────────────▶ reserved
     ▲                                         │
     │ caducidad · pago fallido · cancelado ·  │ pago confirmado (webhook)
     │ liberación manual del admin             │
     └─────────────────────────────────────────┤
     ▲                                         ▼
     └──── "volver a poner a la venta" ── sold_exclusive  (ya no se vende ninguna licencia)
           (admin, solo sin exclusiva activa)
```

## 3. Flujo de compra

```
Cliente            Frontend                     API                                   Stripe
  │ añade al carrito  │ localStorage: solo {beatId, licenseId}
  │ /carrito ────────▶│ POST /checkout/quote ─────▶ precios y disponibilidad desde la BD
  │ "Pagar" ─────────▶│ POST /checkout/session ───▶ 0. ¿pedido con esa idempotencyKey? → misma URL
  │                   │   {items, idempotencyKey}   TRANSACCIÓN (write):
  │                   │                             1. cancelar los pedidos pendientes del cliente (y sus reservas)
  │                   │                             2. revalidar cada línea (priceItems) → si algo falla: 409 CART_CHANGED
  │                   │                             3. INSERT orders + order_items (snapshot: título, licencia,
  │                   │                                condiciones, tipos de archivo, precio)
  │                   │                             4. por cada exclusiva: UPDATE condicional (ver abajo)
  │                   │                                → rowsAffected ≠ 1 ⇒ ROLLBACK + 409 EXCLUSIVE_UNAVAILABLE
  │                   │                             COMMIT
  │                   │                             5. crear sesión de Checkout (expira con la reserva) ─────▶
  │                   │◀── {orderId, url} ──────────  6. INSERT payments(created, checkout_url)
  │                   │   (si Stripe falla: pedido 'failed', reservas liberadas, 502)
  │ paga en Stripe ──────────────────────────────────────────────────────────────────────────────▶│
  │                   │                             ◀──── checkout.session.completed (firmado) ───│
  │                   │                             payment_events (UNIQUE): si ya procesado → 200 duplicate
  │                   │                             TRANSACCIÓN:
  │                   │                             a. payments → succeeded (+ payment_intent)
  │                   │                             b. revalidar: importe y moneda, licencia no comprada ya,
  │                   │                                beat no vendido en exclusiva ni reservado por otro pedido
  │                   │                             c. OK → orders 'paid', license_grants (nº LIC-AAAA-XXXXXXXX),
  │                   │                                exclusivas 'sold_exclusive', sales_count++,
  │                   │                                encolar correos (confirmación, entrega, aviso admin)
  │                   │                             c'. KO → orders 'needs_review', liberar reservas, alerta admin
  │                   │                             d. payment_events.processed_at
  │                   │                             COMMIT → enviar correos · (c') pedir reembolso a Stripe
  │ /compra/completada│ GET /checkout/orders/:id cada 2 s (máx. 2 min) → paid → quita del carrito lo comprado
```

Reserva atómica de una exclusiva (dentro de la transacción de escritura):

```sql
UPDATE beats SET availability = 'reserved', reserved_order_id = :order, reserved_until = :expira
WHERE id = :beat AND status = 'published'
  AND (availability = 'available' OR (availability = 'reserved' AND reserved_until <= :ahora))
  AND NOT EXISTS (SELECT 1 FROM order_items oi JOIN orders o ON o.id = oi.order_id
                  WHERE oi.beat_id = beats.id AND o.status = 'pending' AND o.expires_at > :ahora AND o.id != :order)
```

### Puntos clave

- **Atomicidad:** libSQL serializa las escrituras; el `UPDATE` condicional hace imposible que dos pedidos reserven la
  misma exclusiva (probado con dos checkouts simultáneos). El índice único parcial de `license_grants` es la última barrera.
- **Una exclusiva no se reserva** si otro cliente tiene un pago pendiente que incluya ese beat (aunque sea una licencia
  no exclusiva): así nunca queda una venta normal a medias en conflicto con la exclusiva.
- **Un checkout abierto por cliente:** al abrir uno nuevo se cancelan los anteriores y se caducan sus sesiones de Stripe.
  Si aun así el cliente paga una pestaña antigua, el webhook lo entrega solo si sigue siendo válido (beat libre y licencia
  no comprada ya); si no, `needs_review` y reembolso automático.
- **Duración de la reserva:** `RESERVATION_MINUTES` (30 por defecto) + 1 minuto de margen: Stripe exige que una sesión
  caduque al menos 30 min después de crearse. La sesión de pago y la reserva caducan a la vez.
- **Liberación:** job cada minuto (`orders-expiry`) que marca `expired` los pedidos vencidos y libera sus reservas; también
  `checkout.session.expired`, `async_payment_failed`, la cancelación al volver de Stripe y la liberación manual del admin.
- **Métodos de pago:** solo tarjeta (incluye Apple Pay y Google Pay), de confirmación inmediata, con
  `allowed_payment_method_types: ['card']`. Evita pagos que se confirman días después con la reserva vencida.
- **Precios:** el importe enviado a Stripe se calcula en el backend. El navegador solo guarda identificadores y muestra el
  presupuesto del servidor. IVA incluido en el precio (D-07); Stripe emite el recibo.
- **No se confía en la redirección de éxito:** `/compra/completada` no concede nada; solo consulta el estado.
- **Idempotencia:** cliente → `idempotencyKey` (un UUID por contenido del carrito); API → Stripe con
  `checkout-<orderId>` y `refund-<paymentId>`; Stripe → API con `payment_events` UNIQUE + comprobación del estado del pedido.

## 4. Política durante una exclusiva (D-08, D-09)

- Mientras una exclusiva está **reservada**, se bloquean también las ventas no exclusivas de ese beat.
- Al venderse la exclusiva, las licencias no exclusivas **ya vendidas siguen siendo válidas** y sus compradores pueden
  seguir descargando (se indica en el contrato PDF de la exclusiva).

## 5. Descargas protegidas

1. `GET /downloads/:grantId/:kind` (sesión, desde la cuenta; sin límite de descargas, D-12) o
   `GET /downloads/link/:token` (enlace del correo, válido 7 días).
2. La API comprueba: la licencia existe, `status='active'`, pertenece al usuario (o el token HMAC
   `grantId.kind.expira.firma` es válido y no ha caducado), y el tipo de archivo está en el snapshot `order_items.file_types`.
3. Registra la fila en `downloads` (IP como HMAC, no en claro).
4. Responde `302` a una URL prefirmada del bucket privado válida 5 minutos, con nombre de archivo
   `titulo-licencia.ext` (`Content-Disposition: attachment`).

`kind = pdf` genera al vuelo el **contrato de licencia** (pdfkit, D-11) con los datos congelados del pedido: licenciante,
licenciatario, obra, licencia, archivos, precio, nº de pedido y de licencia, y las condiciones vendidas (no las actuales).
La maqueta está en `apps/api/src/services/licensePdf.ts`: A4 en blanco para imprimir, cabecera negra con el nombre del
productor en la cursiva de la marca y el nº de licencia, datos en tarjetas y condiciones con títulos y listas (el formato
de `parseRichText`). El verde de la marca solo va en filetes y marcas, nunca como texto. `[Productor]` en las condiciones
se sustituye por el nombre del productor, y el primer título se omite si repite el nombre de la licencia. Fuentes Archivo
e IBM Plex Mono incrustadas (latín extendido: nombres como «Łukasz» se ven bien); cabecera, pie y «Página x de y» en
todas las páginas.

Los originales nunca tienen URL pública. Las previews son archivos distintos en el bucket público.

## 6. Reembolsos y disputas

- **Reembolso** (desde el panel o desde el dashboard de Stripe): la API solo lo *solicita*; el efecto llega por el webhook
  `charge.refunded` (reembolso completo) → pago `refunded`, pedido `refunded`, licencias `revoked`, correo al cliente y
  alerta al admin. Una única ruta de código para ambos orígenes.
- **Disputa** (`charge.dispute.created`) → pago `disputed`, licencias `revoked`, alerta al admin. El pedido no cambia de estado.
- **Reembolsos parciales:** no anulan licencias (no hay cupones ni cambios de precio que los justifiquen); se gestionan a mano.
- Si la licencia anulada era **exclusiva**, el beat **no** vuelve a la venta solo: el admin usa "Volver a poner a la venta".

## 7. Estados del pedido

| Estado | Significado |
|---|---|
| `pending` | Sesión de pago abierta (con reservas si incluye exclusivas) |
| `paid` | Pago confirmado por webhook; licencias emitidas |
| `failed` | No se pudo crear la sesión de pago o el pago asíncrono falló |
| `expired` | La sesión caducó sin pago |
| `cancelled` | El cliente volvió sin pagar, abrió otro checkout o el admin liberó la reserva |
| `needs_review` | Cobrado pero no entregable → reembolso automático solicitado |
| `refunded` | Reembolso completo confirmado por Stripe |

## 8. Correos tras la compra

Se encolan en `email_log` dentro de la transacción del webhook y se envían tras el commit: confirmación del pedido,
entrega de licencias (enlaces de 7 días + contrato) y aviso de venta al admin. Además: `orderRefunded` (cliente) y
`adminOrderAlert` (revisión, reembolso, disputa). Un fallo de SMTP nunca revierte una compra; la cola reintenta con
*backoff* y el admin puede reenviar la entrega con enlaces nuevos.

## 9. Productos digitales (Fase 9, ADR-0014)

Mismo carrito, mismo pago y mismas descargas que los beats, con estas diferencias:

| | Licencia de beat | Producto digital |
|---|---|---|
| Línea del carrito | `{kind: "beat", beatId, licenseId}` (una licencia por beat) | `{kind: "product", productId}` (una vez) |
| Exclusividad y reservas | Sí (exclusiva) | No: nunca se agota ni se reserva |
| Se puede comprar si… | Publicado, licencia ofrecida, sin exclusiva vendida ni reservada | Publicado y con precio > 0 |
| Ya comprado | Misma licencia del mismo beat activa → `ALREADY_OWNED` | Compra activa del producto → `ALREADY_OWNED` (también lo impide un índice único) |
| Condiciones | Las de la licencia, en el contrato PDF | Las del producto (`terms`): en la ficha, en el correo de entrega y en «Mis compras». **Sin PDF** (D-44) |
| Qué se descarga | Los tipos de archivo del snapshot del pedido | El archivo **actual** del producto (`/downloads/:grantId/file`): una versión corregida llega también a quien ya lo compró |
| Si deja de venderse | Archivar: los compradores conservan sus descargas | Igual. Si se archiva mientras alguien paga, se le entrega igualmente |
| Reembolso o disputa | Licencia anulada | Compra anulada: el archivo deja de poder descargarse |

- Las condiciones de cada producto se **copian al pedido** (`order_items.license_terms`) como las de las licencias: si
  se cambian después, el comprador conserva las que aceptó.
- **Pago duplicado** (dos checkouts del mismo producto pagados): el segundo pedido pasa a `needs_review` y se
  reembolsa automáticamente, como con los beats.
- La página de compra completada y el carrito quitan del carrito tanto los beats como los productos comprados.
