# ADR-0015 — Identidad visual de MPR Beats: panel de estudio con el verde de la marca

**Estado:** Aceptada · **Fecha:** 2026-12-14 · Amplía [ADR-0004](0004-css-modules-y-tokens.md) (la técnica no cambia:
CSS Modules + tokens).

## Contexto
El diseño de las fases 1–10 era correcto y accesible, pero parecía una plantilla genérica o generada por IA: Space
Grotesk con JetBrains Mono, un hero con una palabra resaltada en color, un espectro decorativo hecho con senos,
rejillas de tarjetas con icono que «flotan» al pasar el ratón y la misma tarjeta redondeada en todas partes. El acento
ámbar era provisional (D-48): faltaban los colores de la marca.

El responsable pidió una web que pareciera una plataforma de producción musical y tomó como referencia el Instagram
de MPR Beats (@mpr.beats): verde neón sobre negro, estudio iluminado con LED verdes y flyers con rotulación en
cursiva muy gruesa. La propuesta (fuentes, paleta y bocetos) se revisó en un lienzo antes de tocar código.

## Decisión
**Lenguaje de equipo de estudio:** paneles separados por líneas de 1 px en lugar de tarjetas flotantes, radios casi
rectos (2–4 px), rótulos de sección como serigrafía de canal («CH 01 TÍTULO ───»), cifras tabulares como en un display
y movimiento seco (sin elevaciones ni rebotes; el botón pulsado «se hunde»).

**Color** (medido en los flyers y las fotos del estudio). Contraste sobre el fondo y sobre el panel más claro (`#181c18`):

| Token | Valor | Uso | Contraste |
|---|---|---|---|
| `--c-bg` | `#0a0c0a` | Fondo: negro con matiz verde | — |
| `--c-surface` / `-2` | `#111411` / `#181c18` | Paneles; filas activas y cabeceras de tabla | — |
| `--c-text` | `#eef2ec` | Texto | 17,3 : 1 · 15,2 : 1 |
| `--c-text-muted` | `#a2aaa0` | Texto secundario | 8,2 : 1 · 7,2 : 1 |
| `--c-text-faint` | `#868e84` | Texto tenue | 5,8 : 1 · 5,1 : 1 |
| `--c-border-control` | `#646b64` | Contorno de controles (WCAG 1.4.11) | 3,6 : 1 · 3,1 : 1 |
| `--c-accent` | `#33d63a` | **Verde MPR**, único acento: sonando, selección, foco, disponible, acción principal | 10,1 : 1 · 8,9 : 1 |
| `--c-accent-ink` | `#04140a` | Texto sobre el verde | 9,8 : 1 |
| `--c-accent-dim` | `#1f7a2a` | Solo decorativo (onda sin reproducir, LED en reposo) | — |
| `--c-danger` / `--c-rec` | `#f0604c` | Errores y estudio presencial (REC) | 6,1 : 1 · 5,3 : 1 |

«Correcto» (`--c-success`) es el mismo verde: un solo LED. El verde menta de algunos reels no se usa en la interfaz:
está demasiado cerca del principal y se confundirían.

**Tipografía:** Archivo (variable, ancho 62–125 % y cursiva) para todo el texto; condensada (`--stretch-display` 68 %,
`--stretch-heading` 75 %) y en mayúsculas en titulares y rótulos, y en cursiva negra en los titulares grandes de la
portada, que recogen la rotulación de los flyers sin imitar la brocha. IBM Plex Mono solo para datos (BPM, tonalidad,
tiempos, precios, etiquetas técnicas), siempre con cifras tabulares. Autoalojadas con `@fontsource`.

**Datos, no adorno:** ninguna forma de onda, medidor o cifra se dibuja si no sale de datos reales (los picos que
calcula el servidor, el catálogo, las licencias).

## Alternativas
- Barlow Condensed + Barlow: más industrial, pero sin versión variable (más ficheros).
- Saira: la más «hardware digital», pero roza la estética gamer y cansa en texto largo.
- Mantener el ámbar: no es el color de la marca.

## Consecuencias
- El cambio de identidad empieza y acaba en `styles/tokens.css`; los componentes usan tokens (no quedan colores fijos
  en los CSS Modules salvo transparencias del fondo).
- Los correos (`apps/api/src/emails/layout.ts`) y el favicon usan la misma paleta.
- Se aplica por fases (ver docs/11 §7): (a) tokens, tipografía y componentes base; (b) reproductor, catálogo y ficha
  de beat; (c) portada, cabecera y logo; (d) servicios, estudio y productos. Las cuatro se completaron el 2026-12-14.
