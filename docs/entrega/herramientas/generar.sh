#!/usr/bin/env bash
# Regenera los PDF de entrega: material de ejemplo → entorno local → capturas → PDF.
# Uso (desde la raíz del repo): npm run docs:pdf            · Solo PDF, sin rehacer capturas: npm run docs:pdf -- --sin-capturas
# Requiere: ffmpeg, ImageMagick (magick), poppler (pdftoppm), zip y los navegadores de Playwright (npx playwright install chromium).
set -euo pipefail
cd "$(dirname "$0")/../../.."                       # raíz del repo
E=docs/entrega; T=$E/herramientas; C=$E/.cache
mkdir -p "$C" "$E/salida"

if [ "${1:-}" != "--sin-capturas" ]; then
  for p in 4020 4022 4183; do fuser -k $p/tcp >/dev/null 2>&1 || true; done
  bash $T/demo.sh "$C/demo"
  npm run build:shared >/dev/null && npm run build -w @beats/api >/dev/null && npm run build -w @beats/web >/dev/null
  node $T/entorno.ts > "$C/api.log" 2>&1 & API=$!
  VITE_DEV_API_TARGET=http://localhost:4020 VITE_ASSETS_URL=http://localhost:4020/media VITE_UPLOAD_ORIGINS=http://localhost:4022 \
    npm run preview -w @beats/web -- --port 4183 --strictPort > "$C/web.log" 2>&1 & WEB=$!
  trap 'kill $API $WEB 2>/dev/null; for p in 4020 4022 4183; do fuser -k $p/tcp >/dev/null 2>&1 || true; done' EXIT
  for _ in $(seq 1 60); do curl -sf localhost:4020/health >/dev/null && curl -sf localhost:4183 >/dev/null && break; sleep 1; done
  rm -rf "$E/img" && node $T/capturas.ts "$E/img"
  # Contrato de licencia real (PDF de la API) → imagen de su primera página.
  pdftoppm -r 110 -png -f 1 -l 1 "$E/img/contrato.pdf" "$E/img/56c"
  magick "$E"/img/56c-*.png -fuzz 2% -trim -bordercolor white -border 40 "$E/img/56-contrato.png"
  rm -f "$E"/img/56c-*.png "$E/img/contrato.pdf"
fi

node $T/pdf.mjs "$PWD/$E/manual.html" "$E/salida/MPR Beats - Manual de usuario.pdf" "MPR Beats · Manual de usuario"
node $T/pdf.mjs "$PWD/$E/documentacion.html" "$E/salida/MPR Beats - Documentación de entrega.pdf" "MPR Beats · Documentación de entrega"
echo "PDF en $E/salida/"
