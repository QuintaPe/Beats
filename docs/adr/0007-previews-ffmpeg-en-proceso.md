# ADR-0007 — Generación de previews con ffmpeg en el proceso de la API

**Estado:** Aceptada · **Fecha:** 2026-12-06

## Contexto
D-05: las previews protegidas las genera el servidor (MP3 128 kbps + voice tag periódico). La generación tarda segundos
y consume CPU; no debe bloquear peticiones ni ejecutarse muchas a la vez.

## Decisión
- ffmpeg se invoca con `child_process.spawn` (argumentos en array, sin shell → sin inyección de comandos).
- Un único filtro `filter_complex`: recorte opcional, remuestreo a 44.1 kHz estéreo, tag con retardo inicial de 4 s
  rellenado hasta el intervalo y repetido con `aloop`, mezcla con `amix` y limitador.
- La forma de onda se calcula en Node decodificando la preview a PCM mono de 4 kHz (sin dependencias extra).
- Trabajador en proceso con cola secuencial (una preview a la vez). Estado persistido en `beats.preview_status`;
  al arrancar, las que quedaron en `processing` se marcan como `failed`.

## Alternativas
- Que el admin suba previews ya preparadas: más trabajo manual (rechazado en D-05).
- Cola externa (Redis/BullMQ) o servicio aparte: más infraestructura sin necesidad con el volumen previsto (D-27).

## Consecuencias
El hosting de la API debe incluir ffmpeg (Dockerfile o paquete del sistema). Si el volumen creciera mucho, el
trabajador puede extraerse a un proceso separado sin cambiar la API: solo lee/escribe `beats` y el almacenamiento.
