import { Link } from 'react-router';
import { Icon } from '../../components/Icon';
import { formatDuration, formatKeyLabel } from '../../lib/format';
import { MiniWave } from './MiniWave';
import { PlayButton } from './PlayButton';
import { usePlayer, usePlayerTime } from './PlayerProvider';
import s from './PlayerBar.module.css';

function Progress() {
  const { seek, track } = usePlayer();
  const { currentTime, duration } = usePlayerTime();
  const total = duration || track?.durationSeconds || 0;
  const pct = total ? (currentTime / total) * 100 : 0;
  return (
    <>
      <div className={s.progress}>
        <span className={`${s.counter} mono`}>{formatDuration(currentTime)}</span>
        {/* La onda real del beat (si la hay) se dibuja bajo el deslizador, que queda transparente encima. */}
        <div className={[s.scrub, track?.wavePeaks?.length && s.hasWave].filter(Boolean).join(' ')}>
          <MiniWave peaks={track?.wavePeaks} progress={total ? currentTime / total : 0} active className={s.wave} />
          <input
          type="range"
          className={s.range}
          min={0}
          max={total || 1}
          step={0.1}
          value={Math.min(currentTime, total || 1)}
          onChange={(e) => seek(Number(e.target.value))}
          style={{ ['--pct' as string]: `${pct}%` }}
          aria-label="Posición de reproducción"
          aria-valuetext={`${formatDuration(currentTime)} de ${formatDuration(total)}`}
          />
        </div>
        <span className={`${s.time} mono`}>{formatDuration(total)}</span>
      </div>
      <span className={s.mobileProgress} style={{ transform: `scaleX(${pct / 100})` }} aria-hidden="true" />
    </>
  );
}

/** Barra fija inferior. Solo aparece cuando se ha reproducido algo. */
export function PlayerBar() {
  const p = usePlayer();
  if (!p.track) return null;
  const { track } = p;
  const key = formatKeyLabel(track.keyRoot ?? null, track.keyMode ?? null);
  const volumePct = (p.muted ? 0 : p.volume) * 100;

  return (
    <section className={s.bar} aria-label="Reproductor">
      <div className={s.inner}>
        <div className={s.track}>
          {track.coverUrl ? (
            <img className={s.cover} src={track.coverUrl} alt="" width={48} height={48} />
          ) : (
            <span className={s.cover} aria-hidden="true" />
          )}
          <div className={s.meta}>
            <Link to={`/${track.kind === 'product' ? 'productos' : 'beats'}/${track.slug}`} className={s.title}>
              {track.title}
            </Link>
            <span className={s.sub}>
              {p.error ? (
                <span className={s.error}>{p.error}</span>
              ) : (
                <span className="mono">{track.subtitle ?? `${track.bpm} BPM${key ? ` · ${key}` : ''}`}</span>
              )}
            </span>
          </div>
        </div>

        <div className={s.center}>
          <div className={s.transport}>
            <button className={s.iconBtn} onClick={p.prev} disabled={!p.hasPrev} aria-label="Anterior">
              <Icon name="prev" size={18} />
            </button>
            <PlayButton track={track} size={42} />
            <button className={s.iconBtn} onClick={p.next} disabled={!p.hasNext} aria-label="Siguiente">
              <Icon name="next" size={18} />
            </button>
          </div>
          <Progress />
        </div>

        <div className={s.volume}>
          <button className={s.iconBtn} onClick={p.toggleMute} aria-label={p.muted ? 'Activar sonido' : 'Silenciar'} aria-pressed={p.muted}>
            <Icon name={p.muted || p.volume === 0 ? 'volumeOff' : 'volume'} size={18} />
          </button>
          <input
            type="range"
            className={s.range}
            min={0}
            max={1}
            step={0.01}
            value={p.muted ? 0 : p.volume}
            onChange={(e) => p.setVolume(Number(e.target.value))}
            style={{ ['--pct' as string]: `${volumePct}%` }}
            aria-label="Volumen"
            aria-valuetext={`${Math.round(volumePct)} %`}
          />
        </div>
      </div>
    </section>
  );
}
