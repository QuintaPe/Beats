# 05 — Compras, licencias y descargas

La parte más crítica del sistema. Regla de oro: **el frontend solo muestra; el backend decide.**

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
     │ caducidad / pago fallido / cancelado    │ pago confirmado (webhook)
     └─────────────────────────────────────────┤
                                               ▼
                                         sold_exclusive  (terminal; ya no se vende ninguna licencia)
```

## 3. Flujo de compra

```
Cliente            Frontend                    API                         Pasarela
  │ añade al carrito  │ (localStorage: beatId+licenseId, sin precios fiables)
  │ "Pagar" ─────────▶│ POST /checkout/quote ─────▶ recalcula precios y disponibilidad
  │                   │ POST /checkout/session ───▶ TRANSACCIÓN (write):
  │                   │   (idempotencyKey)          1. ¿existe pedido con esa key? → devolverlo
  │                   │                             2. validar items (publicado, licencia habilitada, beat no vendido)
  │                   │                             3. por cada exclusiva:
  │                   │                                UPDATE beats SET availability='reserved',
  │                   │                                  reserved_order_id=?, reserved_until=?
  │                   │                                WHERE id=? AND (availability='available'
  │                   │                                  OR (availability='reserved' AND reserved_until < now))
  │                   │                                → rowsAffected = 0 ⇒ ROLLBACK + 409
  │                   │                             4. INSERT orders + order_items (snapshots)
  │                   │                             COMMIT
  │                   │                             5. crear sesión de pago (expira = reserva) ────────▶
  │                   │◀── URL de pago ─────────────  6. INSERT payments(created)
  │ paga ─────────────────────────────────────────────────────────────────────────────────────────▶│
  │                   │                             ◀──── webhook checkout.session.completed ───────│
  │                   │                             TRANSACCIÓN:
  │                   │                             a. INSERT payment_events (UNIQUE → si existe, 200 y salir)
  │                   │                             b. verificar importe y moneda == pedido
  │                   │                             c. orders.status='paid', payments.status='succeeded'
  │                   │                             d. INSERT license_grants por item
  │                   │                             e. exclusivas: availability='sold_exclusive'
  │                   │                             f. sales_count++
  │                   │                             COMMIT → encolar correos (cliente + admin)
  │ página "gracias"  │ polling /orders/:id/status → paid → muestra descargas
```

### Puntos clave

- **Atomicidad:** libSQL serializa las escrituras; el `UPDATE` condicional dentro de una transacción `write` hace
  imposible que dos pedidos reserven la misma exclusiva. El índice único parcial en `license_grants` es la última barrera.
- **Duración de la reserva:** 30 min (mínimo que permite Stripe para la caducidad de una sesión de Checkout). La sesión
  de pago se crea con la misma caducidad, de modo que no se puede pagar una reserva vencida.
- **Liberación:** un job cada minuto marca como `expired` los pedidos pendientes caducados y libera sus reservas.
  Los webhooks `checkout.session.expired` / pago fallido también la liberan.
- **Caso límite** (pago confirmado con la reserva ya perdida, p. ej. métodos de pago asíncronos): el pedido pasa a
  `needs_review`, se notifica al admin y se reembolsa automáticamente. Para evitarlo, se limitarán los métodos de pago
  a los de confirmación inmediata (tarjeta, Apple/Google Pay).
- **Precios:** el importe enviado a la pasarela se calcula en el backend con los datos de la BD. El precio del carrito
  en el navegador es solo informativo.
- **No se confía en la redirección de éxito:** la página de "gracias" no concede nada; solo consulta el estado.

## 4. Política durante una exclusiva (pendiente de confirmar)

Propuesta por defecto:
- Mientras una exclusiva está **reservada**, se bloquean también las ventas no exclusivas de ese beat
  (evita vender una licencia Basic de un beat que en minutos será exclusivo).
- Al venderse la exclusiva, las licencias no exclusivas **ya vendidas siguen siendo válidas** y sus compradores pueden
  seguir descargando (práctica estándar del sector, se indica en las condiciones de la licencia exclusiva).

## 5. Descargas protegidas

1. `GET /downloads/:grantId/files/:fileType` (sesión) o `GET /downloads/link/:token` (enlace del correo).
2. La API comprueba: licencia existe, `status='active'`, pertenece al usuario (o el token HMAC es válido y no ha caducado),
   y el tipo de archivo está incluido en el snapshot `order_items.file_types`.
3. Registra la fila en `downloads`.
4. Responde `302` a una URL prefirmada del bucket privado válida 5 minutos con `Content-Disposition: attachment`.

Los originales nunca tienen URL pública. Las previews son archivos distintos en el bucket público.
Opcional: límite de descargas por licencia (decisión pendiente).

## 6. Reembolsos y disputas

Webhook `charge.refunded` / `charge.dispute.created` → `payments.status` actualizado, `license_grants.status='revoked'`,
descargas bloqueadas. Si la licencia revocada era exclusiva, el beat **no** vuelve a venta automáticamente: el admin decide.

## 7. Correos tras la compra

Se encolan en `email_log` dentro del procesamiento del webhook y se envían fuera de la transacción.
Un fallo de SMTP nunca revierte una compra; el job de correo reintenta con *backoff* y el admin puede reenviar.
