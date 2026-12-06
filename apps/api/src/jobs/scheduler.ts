import type { Logger } from '../lib/logger.js';

export interface Job {
  name: string;
  everyMs: number;
  run: () => Promise<unknown>;
}

/**
 * Planificador mínimo en proceso. Cada tarea nunca se solapa consigo misma.
 * Válido con una instancia de API; con varias, las tareas son seguras igualmente
 * (todas reclaman filas con UPDATE condicionales), solo se ejecutarían más a menudo.
 */
export function startJobs(jobs: Job[], logger: Logger) {
  const timers = jobs.map((job) => {
    let running = false;
    const tick = async () => {
      if (running) return;
      running = true;
      try {
        await job.run();
      } catch (err) {
        logger.error({ err, job: job.name }, 'Error en tarea programada');
      } finally {
        running = false;
      }
    };
    const t = setInterval(tick, job.everyMs);
    t.unref();
    return t;
  });
  return () => timers.forEach(clearInterval);
}
