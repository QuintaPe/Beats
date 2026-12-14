import type { KeyboardEvent, PointerEvent } from 'react';
import { formatDuration } from '../../lib/format';
import { usePlayer, usePlayerTime, type Track } from './PlayerProvider';
import s from './Waveform.module.css';

/**
 * Forma de onda de la preview (picos calculados en el servidor). Si el beat está sonando,
 * muestra el progreso y permite saltar con clic o con las flechas del teclado (slider accesible).
 */
export function Waveform({ track, peaks, height = 72 }: { track: Track; peaks: number[]; height?: number }) {
  const player = usePlayer();
  const { currentTime, duration } = usePlayerTime();
  const isCurrent = player.track?.id === track.id;
  const progress = isCurrent && duration > 0 ? currentTime / duration : 0;

  const seekTo = (fraction: number) => {
    if (!isCurrent) {
      player.toggle(track);
      return;
    }
    player.seek(Math.max(0, Math.min(1, fraction)) * duration);
  };

  const onPointer = (e: PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    seekTo((e.clientX - rect.left) / rect.width);
  };

  const onKey = (e: KeyboardEvent) => {
    if (!isCurrent || !duration) return;
    if (e.key === 'ArrowRight') player.seek(Math.min(duration, currentTime + 5));
    else if (e.key === 'ArrowLeft') player.seek(Math.max(0, currentTime - 5));
    else return;
    e.preventDefault();
  };

  return (
    <div
      className={[s.wave, isCurrent && s.current].filter(Boolean).join(' ')}
      style={{ ['--h' as string]: `${height}px` }}
      role="slider"
      tabIndex={track.previewUrl ? 0 : -1}
      aria-label={`Progreso de ${track.title}`}
      aria-valuemin={0}
      aria-valuemax={Math.round(duration || track.durationSeconds || 0)}
      aria-valuenow={Math.round(isCurrent ? currentTime : 0)}
      aria-valuetext={`${formatDuration(isCurrent ? currentTime : 0)} de ${formatDuration(duration || track.durationSeconds)}`}
      aria-disabled={!track.previewUrl}
      onPointerDown={track.previewUrl ? onPointer : undefined}
      onKeyDown={onKey}
    >
      {peaks.map((p, i) => (
        <span
          key={i}
          className={[s.bar, i / peaks.length < progress && s.played].filter(Boolean).join(' ')}
          style={{ height: `${Math.max(4, p * 100)}%` }}
        />
      ))}
      {isCurrent && <span className={s.head} style={{ left: `${progress * 100}%` }} aria-hidden="true" />}
    </div>
  );
}
