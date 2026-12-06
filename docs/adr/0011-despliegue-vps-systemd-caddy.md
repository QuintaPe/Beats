# ADR-0011 — API en un VPS propio con systemd y Caddy

**Estado:** Aceptada · **Fecha:** 2026-12-06 · Decisión D-29 (ajusta D-24)

## Contexto
La API necesita un proceso persistente: genera previews con ffmpeg, ejecuta tareas periódicas (cola de correo,
caducidad de reservas, limpiezas) y recibe webhooks de Stripe. El cliente prefiere un servidor propio a una
plataforma gestionada.

## Decisión
- **Node 22+ y ffmpeg** instalados en el VPS (Debian/Ubuntu), con un usuario de sistema sin privilegios (`beats`).
- **systemd** gestiona el proceso (`deploy/beats-api.service`): reinicio automático, `EnvironmentFile` con los
  secretos (permisos 600), endurecimiento (`NoNewPrivileges`, `ProtectSystem=strict`, `PrivateTmp`…), logs en journald
  y parada ordenada con `SIGTERM` (la API ya espera a la cola de correo y a las previews en curso).
- **Caddy** delante como proxy inverso con HTTPS automático (Let's Encrypt) en `api.tudominio.com`, compresión y
  límite de tamaño del cuerpo. `TRUST_PROXY=1` para que el rate limit vea la IP real.
- **Despliegue** con un script (`deploy/deploy.sh`): `git pull` de una etiqueta, `npm ci`, build, `npm run ci`
  opcional, migraciones y `systemctl restart`. Sin contenedores.
- Una sola instancia (D-27). La BD (Turso) y los archivos (R2) están fuera del VPS: el servidor no guarda estado
  propio, así que se puede reconstruir desde cero con la guía de despliegue.

## Alternativas
- **Docker en el VPS:** aísla dependencias, pero añade una capa (imagen, registro, actualizaciones) que con un solo
  proceso Node no compensa.
- **PaaS (Render, Fly.io, Railway):** menos mantenimiento, pero el cliente quiere controlar el servidor; además ffmpeg
  y los procesos largos condicionan el plan.
- **PM2:** gestor de procesos adicional; systemd ya viene en el sistema y ofrece lo mismo.

## Consecuencias
- El mantenimiento del sistema (actualizaciones de seguridad, cortafuegos, copias del `.env`) es responsabilidad del
  cliente; la guía `docs/12-despliegue.md` lo detalla.
- Escalar a varias instancias requeriría un rate limit compartido (documentado en docs/06) y repartir las tareas
  periódicas, que ya son seguras con varias instancias (claims con `UPDATE` condicional).
