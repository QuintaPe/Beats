# ADR-0001 — Monorepo con npm workspaces y esquemas compartidos

**Estado:** Aceptada · **Fecha:** 2026-12-06

## Contexto
Frontend y backend deben estar separados pero validar con las mismas reglas, sin duplicar lógica.

## Decisión
Un repositorio con `apps/api`, `apps/web` y `packages/shared` gestionado con npm workspaces. `shared` contiene
esquemas Zod, constantes (tonalidades, tipos de archivo, estados) y tipos de los DTOs.

## Alternativas
- Dos repositorios: obliga a publicar/versionar el paquete compartido o a duplicar esquemas.
- Turborepo/Nx: útiles a gran escala; innecesarios para dos aplicaciones.

## Consecuencias
Un único `npm install`, tipos de extremo a extremo. Despliegues siguen siendo independientes (cada app tiene su build).
