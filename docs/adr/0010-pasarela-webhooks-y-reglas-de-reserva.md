# ADR-0010 — Pasarela de pago tras una interfaz, procesamiento de webhooks y reglas de reserva

**Estado:** Aceptada · **Fecha:** 2026-12-06 · Complementa [ADR-0006](0006-exclusividad-reserva-atomica.md)

## Contexto
La Fase 4 conecta el checkout con Stripe Checkout (D-02). Hay que decidir cómo se aísla Stripe del resto del código, cómo
se procesan los webhooks (que llegan duplicados, desordenados o con reintentos) y qué reglas evitan entregar algo
incorrecto cuando el cobro y la reserva no coinciden en el tiempo.

## Decisión

### 1. Interfaz `PaymentGateway` (`src/services/payments.ts`)
Cuatro operaciones: `createCheckoutSession`, `expireCheckoutSession`, `refund`, `parseWebhook`. `parseWebhook` verifica la
firma y traduce el evento de Stripe a un tipo propio y reducido (`PaymentEvent`) con `mapStripeEvent`. Los módulos de
checkout y pagos no importan `stripe`.
En las pruebas se usa un doble que **no** imita la verificación: firma y comprueba con la librería real de Stripe
(`generateTestHeaderString` + `constructEvent`) y traduce con el mismo `mapStripeEvent` de producción.

### 2. Procesamiento del webhook
- Ruta montada antes de `express.json()` (cuerpo *raw* para la firma), sin CSRF ni sesión.
- `payment_events` con `UNIQUE (provider, provider_event_id)`: un evento ya procesado (`processed_at`) se responde
  `200 {duplicate: true}`. Uno registrado pero con error se reprocesa en el siguiente reintento.
- Todo el efecto de un evento (estados, licencias, disponibilidad, contadores, **encolado** de correos y la marca de
  procesado) va en **una transacción**. Las llamadas de red (envío de correo, reembolso automático) van después del commit.
- Si el procesamiento falla: se guarda el error en `payment_events.error` y se responde 500 para que Stripe reintente.
- Además de la unicidad del evento, cada operación comprueba el estado actual del pedido/pago, así que dos eventos
  distintos con el mismo efecto (`completed` + `async_payment_succeeded`) tampoco duplican nada.
- Reembolsos: la API solo los *pide*; el efecto (anular licencias) llega siempre por `charge.refunded`, venga el
  reembolso del panel o del dashboard de Stripe.

### 3. Reglas de reserva y revalidación
- **Un checkout abierto por cliente:** abrir uno nuevo cancela los pedidos pendientes anteriores del cliente y caduca sus
  sesiones de Stripe (mejor esfuerzo).
- **Exclusiva solo sin pagos pendientes ajenos del beat:** el `UPDATE` de reserva incluye un `NOT EXISTS` sobre pedidos
  pendientes vigentes con ese beat. Junto con D-08 (reservado ⇒ no se vende nada más), garantiza que nunca conviven una
  venta normal en curso y una exclusiva.
- **Solo tarjeta** (`allowed_payment_method_types: ['card']`, incluye Apple/Google Pay): confirmación inmediata, de modo
  que un pago no puede confirmarse días después de vencer la reserva.
- **Revalidación al cobrar:** importe y moneda, licencia no comprada ya por el cliente, beat no vendido en exclusiva ni
  reservado por otro pedido vigente. Un pedido `cancelled` o `expired` cuyo pago llega tarde se **entrega si sigue siendo
  válido**; si no, pasa a `needs_review`, se liberan sus reservas, se avisa al admin y se pide el reembolso automático.
- **Una exclusiva reembolsada no vuelve sola a la venta:** el admin decide ("Volver a poner a la venta", solo si no
  queda ninguna exclusiva activa).

## Alternativas descartadas
- **Usar el SDK de Stripe directamente en los módulos:** acopla la lógica de negocio al proveedor y obliga a simular su
  API en las pruebas.
- **Confirmar la compra en la redirección de éxito** o consultando la sesión desde el navegador: manipulable y frágil
  (el cliente puede cerrar la pestaña). Solo el webhook firmado concede licencias.
- **Enviar los correos dentro de la transacción:** una caída del SMTP revertiría una venta cobrada.
- **Permitir varios checkouts abiertos por cliente:** multiplica las reservas bloqueadas y los pagos duplicados.
- **Stripe Tax / cálculo de impuestos en el checkout:** innecesario con precios con IVA incluido (D-07).

## Consecuencias
- Nunca se entrega una licencia que no corresponda; el coste del caso límite es un reembolso automático y una alerta.
- Cambiar de pasarela supone implementar `PaymentGateway` y su traducción de eventos, sin tocar checkout ni licencias.
- Stripe exige que una sesión caduque al menos 30 min después de crearse: la reserva dura `RESERVATION_MINUTES` + 1 min.
- Los métodos de pago asíncronos (SEPA, transferencias) quedan fuera; añadirlos requeriría reservas largas o aceptar
  reembolsos más frecuentes.
