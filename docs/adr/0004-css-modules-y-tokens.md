# ADR-0004 — CSS Modules + design tokens

**Estado:** Aceptada · **Fecha:** 2026-12-06

## Contexto
Se pide CSS moderno, mantenible y consistente, con una identidad visual propia (no de plantilla) y sin dependencias innecesarias.

## Decisión
CSS Modules (soporte nativo en Vite) + variables CSS en `styles/tokens.css` para color, tipografía, espaciado, radios,
sombras y animación. CSS moderno: `clamp()`, container queries, `:focus-visible`, nesting nativo.

## Alternativas
- Tailwind: rápido, pero tiende a diseños reconocibles de plantilla y añade tooling.
- CSS-in-JS (styled-components…): coste en tiempo de ejecución.

## Consecuencias
Cero runtime, estilos aislados por componente, un único lugar para cambiar la identidad visual.
