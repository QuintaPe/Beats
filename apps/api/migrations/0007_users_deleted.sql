-- Eliminación de usuarios desde el panel (D-60). Un usuario sin pedidos se borra; uno con pedidos se anonimiza: se
-- conservan pedidos y licencias (registro de venta y prueba de la licencia, con el nombre y correo de la compra) y la
-- cuenta queda marcada aquí, sin datos personales y sin acceso.
ALTER TABLE users ADD COLUMN deleted_at TEXT;
