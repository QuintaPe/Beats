# ADR-0002 — Sesiones opacas en servidor en lugar de JWT

**Estado:** Aceptada · **Fecha:** 2026-12-06

## Contexto
Hace falta autenticación segura con roles, cierre de sesión real e invalidación tras cambiar la contraseña.

## Decisión
Token aleatorio en cookie `httpOnly; Secure; SameSite=Lax`; en BD solo su hash SHA-256 (`sessions`). Cada petición
autenticada busca la sesión por hash (consulta indexada).

## Alternativas
- JWT de acceso + refresh: sin estado, pero la revocación inmediata exige listas negras o tokens cortos con rotación;
  más complejidad sin beneficio a esta escala. Guardar JWT en `localStorage` expone a XSS.

## Consecuencias
Revocación inmediata y simple. Una consulta extra por petición autenticada (aceptable). Requiere web y API en el mismo
*site* (dominio raíz) para que la cookie funcione con `SameSite=Lax`.
