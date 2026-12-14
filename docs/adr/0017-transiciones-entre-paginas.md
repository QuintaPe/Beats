# ADR-0017 — Transiciones entre páginas con View Transitions

**Estado:** Aceptada · **Fecha:** 2026-12-14 · Relacionada con [ADR-0015](0015-identidad-visual-mpr.md) (identidad
visual).

## Contexto
Al cambiar de página, el contenido se sustituía de golpe. La web es una SPA con React Router (`createBrowserRouter`), que
admite `viewTransition` por navegación, pero no tiene una opción global y hay unos 130 `<Link>`, además de
`navigate()` y `<Navigate>`.

## Decisión
- **Un único punto:** `lib/viewTransitions.ts` envuelve `router.navigate` (lo llaman `<Link>`, `NavLink`, `useNavigate`
  y `<Navigate>`) y añade `viewTransition: true` cuando la navegación **cambia de ruta**. Cambiar solo la búsqueda o el
  ancla (filtros, paginación, pestañas en la URL) no anima, para que filtrar siga siendo inmediato. Un
  `viewTransition: false` explícito se respeta. Ojo: `<Link>` pasa `viewTransition: undefined`, por eso se usa `??`.
- **Qué se mueve:** la página saliente se desvanece subiendo 8 px (160 ms) y la nueva entra subiendo 12 px (280 ms).
  La cabecera pública, la barra lateral del panel, el reproductor y los avisos tienen `view-transition-name` propio y
  no animan: se quedan quietos mientras cambia el contenido. Estilos en `styles/global.css`.
- **Accesibilidad y compatibilidad:** con «reducir movimiento» no hay animación. En navegadores sin
  `document.startViewTransition` no se toca nada y se navega igual que antes.

## Consecuencias
- Depende de un detalle interno de React Router (`router.navigate` reasignable). Si una versión futura ofrece una opción
  global, se cambia este módulo y nada más.
- Un nuevo elemento fijo (otra barra, un menú flotante) debe llevar su `view-transition-name` para no fundirse con la
  página.
