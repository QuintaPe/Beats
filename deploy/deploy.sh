#!/usr/bin/env bash
# Despliega una versión de la API en el VPS (ADR-0011, docs/12-despliegue.md). Se ejecuta como el usuario `beats`:
#   /srv/beats/deploy/deploy.sh v1.2.0      (etiqueta, rama o commit; por defecto, origin/main)
# Requiere en sudoers: beats ALL=(root) NOPASSWD: /usr/bin/systemctl restart beats-api, /usr/bin/systemctl is-active beats-api
set -euo pipefail

REF="${1:-origin/main}"
APP_DIR=/srv/beats
ENV_FILE=/etc/beats/api.env
HEALTH_URL=http://127.0.0.1:4000/health

cd "$APP_DIR"
PREV=$(git rev-parse HEAD)
echo "→ Versión actual: $PREV"

git fetch --tags --prune origin
git checkout --detach "$REF"
echo "→ Desplegando: $(git rev-parse HEAD) ($REF)"

# Dependencias exactas del lockfile (incluye las de desarrollo: hacen falta para compilar).
npm ci --no-audit --no-fund
npm run build:shared
npm run build -w @beats/api
npm run test -w @beats/api

# Migraciones antes de reiniciar: son aditivas y la versión anterior sigue funcionando con el esquema nuevo.
(cd apps/api && node --env-file="$ENV_FILE" dist/scripts/migrate.js)

sudo /usr/bin/systemctl restart beats-api

for i in $(seq 1 20); do
  if curl -fsS "$HEALTH_URL" >/dev/null 2>&1; then
    echo "✓ API en marcha ($(git rev-parse --short HEAD))"
    exit 0
  fi
  sleep 1
done

echo "✗ La API no responde tras el reinicio. Volviendo a $PREV (las migraciones no se revierten)." >&2
git checkout --detach "$PREV"
npm ci --no-audit --no-fund
npm run build:shared
npm run build -w @beats/api
sudo /usr/bin/systemctl restart beats-api
echo "Revisa: journalctl -u beats-api -n 100" >&2
exit 1
