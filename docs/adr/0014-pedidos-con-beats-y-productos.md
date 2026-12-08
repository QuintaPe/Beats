# ADR-0014 — Pedidos con licencias de beats y productos digitales

**Estado:** Aceptada · **Fecha:** 2026-12-07 · Decisiones D-46 y D-47 · Amplía [ADR-0006](0006-exclusividad-reserva-atomica.md) y [ADR-0010](0010-pasarela-webhooks-y-reglas-de-reserva.md)

## Contexto
El cliente vende productos digitales (drumkits y plantillas vocales de FL Studio) con el mismo pago y la misma
descarga segura que los beats, y en el mismo carrito (docs/14, Fase 9). El esquema de ventas suponía que cada línea
era una licencia de un beat: `order_items.beat_id`, `license_grants.beat_id/license_id` y `downloads.beat_file_id`
son `NOT NULL`.

## Decisión
- **Un solo modelo de venta para los dos tipos de artículo.** Cada línea de pedido tiene `kind` (`beat` | `product`)
  y referencia, según el tipo, `beat_id` + `license_id` o `product_id`; una restricción `CHECK` impide mezclar.
  La licencia emitida (`license_grants`) y la descarga (`downloads`) siguen el mismo patrón. Checkout, webhook,
  reembolsos, disputas, reenvío de la entrega, «Mis compras» y el panel tienen un único flujo con ramas por tipo.
- La línea guarda la copia de lo vendido, también para productos: título (`title`, antes `beat_title`), tipo
  (`license_name`: «Drumkit»…), condiciones de uso (`license_terms`) y precio.
- **Reglas de los productos:** no son exclusivos ni se reservan (no hay stock); un cliente no puede tener dos veces
  el mismo producto (índice único parcial sobre las licencias activas, como la exclusividad); el archivo entregado es
  el **actual** del producto, así una versión corregida llega también a quien ya lo compró. Sin contrato PDF (D-44):
  las condiciones se muestran en la ficha, el correo de entrega y la cuenta.
- **Migración `0005_products.sql`.** SQLite no permite quitar un `NOT NULL` ni cambiar un `CHECK` con `ALTER TABLE`:
  hay que reconstruir la tabla. Las migraciones se aplican en una transacción y ahí no se pueden desactivar las
  claves foráneas, así que una tabla referenciada no se puede borrar y recrear sola (comprobado en libSQL: falla al
  confirmar). Se reconstruye **la cadena completa** `order_items` ← `license_grants` ← `downloads` (nada más la
  referencia): se crean las tablas nuevas, se copian todas las filas, se borran las viejas de la hoja a la raíz y se
  renombran. Todo o nada, con las claves, restricciones e índices de antes. En producción solo hay pedidos de prueba
  (D-47), pero la migración se prueba igualmente con datos.
- **Archivos de los productos sin reconstruir `media_assets`** (la referencian `beats` y `beat_files`, y a `beats`
  casi toda la base): se usan dos tipos que la restricción ya admite. `preview` para la demo MP3 (pública, como las
  previews de los beats, D-43) y `document` para el archivo entregable (ZIP privado, hasta 2 GB).

## Alternativas
- **Tablas aparte para los productos** (líneas, licencias y descargas propias): no toca las ventas existentes, pero
  duplica consultas y lógica en checkout, webhook, reembolsos, correos, cuenta y panel. Descartada (D-46).
- **Desactivar las claves foráneas durante la migración** (receta de SQLite en 12 pasos): exige ejecutarla fuera de
  una transacción, sin atomicidad, y en Turso remoto cada sentencia puede ir por una conexión distinta. Descartada.
- **Reconstruir `media_assets` para nombrar los tipos nuevos:** obligaría a reconstruir casi todo el esquema.

## Consecuencias
- El código de ventas distingue el tipo de línea; los textos que hablaban de «beat» se generalizan («artículo»).
- Carritos antiguos guardados en el navegador (sin `kind`) siguen valiendo: la API los interpreta como beats.
- Un producto vendido no se puede borrar (`ON DELETE RESTRICT`), solo archivar; sus compradores lo siguen
  descargando.
