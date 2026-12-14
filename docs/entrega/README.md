# Documentación de entrega (PDF para el cliente)

Fuentes de los dos documentos que se entregan a MPR Beats:

| Archivo | PDF generado |
|---|---|
| `manual.html` | «MPR Beats - Manual de usuario.pdf»: guía ilustrada de la web y del panel |
| `documentacion.html` | «MPR Beats - Documentación de entrega.pdf»: funcionalidades, compras, arquitectura, seguridad, mantenimiento, puesta en marcha y anexos técnicos |

Son documentos para el cliente: no mencionan el servidor del desarrollador ni cómo se crean cuentas de
administrador, y no incluyen secretos.

## Regenerar

```bash
npm run docs:pdf                    # material de ejemplo → entorno local → capturas → PDF
npm run docs:pdf -- --sin-capturas  # solo PDF, reutilizando las capturas de img/
```

Salida en `docs/entrega/salida/`. Requiere ffmpeg, ImageMagick (`magick`), poppler (`pdftoppm`), `zip` y el
Chromium de Playwright.

## Cómo funciona (`herramientas/`)

| Script | Qué hace |
|---|---|
| `demo.sh` | Sintetiza con ffmpeg e ImageMagick 5 beats (máster, stems, portada), 2 productos y un voice tag en `.cache/demo` (una sola vez) |
| `entorno.ts` | API compilada con BD desechable, datos de ejemplo (beats, productos, mensajes sobre servicios) y S3 simulado; puertos 4020 (API), 4022 (S3) y 4183 (web) |
| `capturas.ts` | Recorre la web y el panel con Playwright, simula compras con webhooks firmados y renderiza los correos con las plantillas reales → `img/` |
| `pdf.mjs` | HTML → PDF A4 con Chromium, sin partir un título de su contenido |
| `generar.sh` | Orquesta todo y detiene los servidores al terminar |

`img/`, `salida/` y `.cache/` no se versionan: se regeneran. Si cambia una pantalla, basta con volver a
ejecutar `npm run docs:pdf`; si cambia un texto, editar el HTML y usar `--sin-capturas`.
