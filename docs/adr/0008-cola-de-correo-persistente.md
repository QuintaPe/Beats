# ADR-0008 — Cola de correo persistente en la base de datos

**Estado:** Aceptada · **Fecha:** 2026-12-06

## Contexto
Los correos (bienvenida, recuperación, compra, entrega) no pueden perderse si el SMTP falla, y un fallo de SMTP no debe
deshacer la operación que lo origina (un registro, un pago confirmado).

## Decisión
`email_log` actúa como cola: se inserta el correo (plantilla + datos JSON), se intenta enviar en segundo plano y un job
reintenta con backoff (1, 5, 15, 60 min; máximo 5 intentos). Cada envío reclama la fila con un `UPDATE` condicional
sobre `next_attempt_at` (lease de 5 min) para evitar duplicados entre procesos. Al enviarse, los datos se borran
(pueden incluir enlaces sensibles); queda el registro (destinatario, asunto, estado) para el panel.

## Alternativas
- Envío síncrono: un SMTP lento o caído rompería registros y webhooks de pago.
- Cola externa (Redis): infraestructura adicional innecesaria a esta escala.

## Consecuencias
Trazabilidad completa de los correos en el panel y reenvío manual de los fallidos. Las plantillas se renderizan en el
momento del envío, así que un reintento usa la versión vigente de la plantilla.
