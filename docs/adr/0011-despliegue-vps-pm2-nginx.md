# ADR-0011 — API en el VPS propio con PM2 y Nginx

**Estado:** Aceptada · **Fecha:** 2026-12-06 · Decisiones D-29 y D-33 (ajusta D-24)

## Contexto
La API necesita un proceso persistente: genera previews con ffmpeg, ejecuta tareas periódicas (cola de correo,
caducidad de reservas, limpiezas) y recibe webhooks de Stripe. El cliente ya tiene un VPS (AlmaLinux 10, 1 vCPU,
~850 MB de RAM) con otras APIs Node gestionadas por **PM2**, **Nginx + Certbot** delante y un despliegue común
(`~/bin/deploy.sh`, ejecutado como comando forzado de SSH): `git reset` a la rama, `npm install`, `npm run build` y
`pm2 restart <proyecto>`. Beats debe funcionar igual que el resto.

## Decisión
- **PM2** gestiona el proceso `beats` (`ecosystem.config.cjs` en la raíz del repositorio): `--env-file=.env` con los
  secretos en `apps/api/.env` (600), `max_memory_restart` de 300 MB, `kill_timeout` de 30 s para la parada ordenada
  (la API termina correos y previews en curso) y límite de reinicios si la configuración no es válida.
  El arranque con el sistema lo da el `pm2 startup` ya configurado en el VPS (`pm2 save`).
- **Nginx** como proxy inverso en `api.beats.alejandroquintana.dev` (`deploy/nginx-beats-api.conf`), con el
  certificado de **Certbot** como el resto de sitios. La API escucha solo en `127.0.0.1:4001` (`HOST`, `PORT`; el 4000
  ya lo usa otra app) con `TRUST_PROXY=1`.
- **Despliegue** con el `~/bin/deploy.sh` existente, sin cambios: el repositorio vive en `~/apps/beats` y el
  `npm run build` de la raíz compila el paquete compartido, la API y la web (la web se descarta en el VPS; tarda
  menos de un segundo).
- **Migraciones al arrancar** (D-33): la API aplica las pendientes antes de escuchar, porque el script común no tiene
  un paso de migración. Es seguro con una sola instancia (D-27) y migraciones aditivas; una migración aplicada que se
  haya modificado (checksum distinto) impide el arranque.
- **ffmpeg** desde RPM Fusion (free), con el repositorio CRB habilitado.

## Alternativas
- **systemd + Caddy** (primera versión de este ADR): unidad endurecida y HTTPS automático, pero distinto de cómo se
  gestionan las demás apps del servidor; dos formas de operar en la misma máquina.
- **Docker:** el script común lo admite, pero con 850 MB de RAM una imagen con Node y ffmpeg compite con el resto.
- **Migraciones como paso del despliegue:** exigiría cambiar el script común o recordarlo a mano en cada versión.

## Consecuencias
- Operación idéntica a las demás apps: `pm2 logs beats`, `pm2 restart beats`, `ssh deploy@vps beats` para desplegar.
- El script común no ejecuta pruebas ni vuelve atrás solo: antes de desplegar se ejecuta `npm run ci` en local; para
  volver atrás, `git revert` y desplegar de nuevo.
- Memoria justa: la API ocupa ~100–150 MB y ffmpeg añade un pico breve por preview. PM2 la reinicia si pasa de 300 MB.
- Los logs de PM2 crecen sin límite si no se instala `pm2-logrotate` (recomendado en [12](../12-despliegue.md)).
