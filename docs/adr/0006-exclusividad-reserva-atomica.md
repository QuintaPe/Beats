# ADR-0006 — Exclusividad mediante reserva atómica y confirmación por webhook

**Estado:** Aceptada · **Fecha:** 2026-12-06

## Contexto
Una licencia exclusiva solo puede venderse una vez y debe evitarse la compra simultánea. El pago ocurre fuera de nuestro
sistema y puede tardar minutos.

## Decisión
1. Al crear el checkout, `UPDATE beats SET availability='reserved' … WHERE availability='available' (o reserva caducada)`
   dentro de una transacción de escritura; si no afecta a ninguna fila → 409.
2. La sesión de pago caduca a la vez que la reserva (30 min).
3. Solo el webhook firmado confirma la venta: emite la licencia y pasa el beat a `sold_exclusive`.
4. Índice único parcial `license_grants(beat_id) WHERE is_exclusive=1 AND status='active'` como garantía final.
5. Job periódico libera reservas caducadas.

## Alternativas
- Comprobar disponibilidad solo al recibir el pago: permite que dos clientes paguen y obliga a reembolsar a uno.
- Bloqueos en memoria: no sobreviven a reinicios ni a varias instancias.

## Consecuencias
Sin condiciones de carrera con independencia del número de instancias de la API (la BD serializa). Un cliente que
abandona el pago bloquea el beat hasta 30 min (aceptable y configurable).
