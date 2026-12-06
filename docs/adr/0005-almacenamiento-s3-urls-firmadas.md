# ADR-0005 — Almacenamiento S3-compatible con URLs firmadas

**Estado:** Aceptada · **Fecha:** 2026-12-06

## Contexto
Los archivos de audio no se guardan en Turso. Los originales deben estar protegidos; las previews y portadas deben
servirse rápido.

## Decisión
Almacenamiento S3-compatible (propuesta: Cloudflare R2) con un bucket público (portadas, previews) y uno privado
(originales). Subidas del admin y descargas de clientes mediante URLs prefirmadas de corta duración; Express nunca
transmite los archivos grandes. Claves de objeto generadas por el servidor.

## Alternativas
- Disco local del servidor: no escala, se pierde en despliegues efímeros, consume ancho de banda de la API.
- Pasar los archivos por la API: más control, pero consume memoria/ancho de banda y complica los WAV/stems grandes.

## Consecuencias
Proveedor intercambiable (cualquier S3-compatible). La descarga se autoriza en la API y se sirve desde el almacenamiento.
Una URL firmada filtrada es válida solo 5 minutos.
