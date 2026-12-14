import s from './MiniWave.module.css';

/**
 * Forma de onda reducida y decorativa (la versión interactiva y accesible es `Waveform`). Los picos son reales
 * (`wavePeaks` del catálogo); `progress` (0–1) pinta en verde lo ya reproducido. Sin picos no dibuja nada.
 */
export function MiniWave({ peaks, progress = 0, active = false, className }: { peaks: number[] | null | undefined; progress?: number; active?: boolean; className?: string }) {
  if (!peaks?.length) return null;
  return (
    <span className={[s.wave, active && s.active, className].filter(Boolean).join(' ')} aria-hidden="true">
      {peaks.map((p, i) => (
        <span key={i} className={(i + 0.5) / peaks.length <= progress ? s.played : undefined} style={{ height: `${Math.max(8, p * 100)}%` }} />
      ))}
    </span>
  );
}
