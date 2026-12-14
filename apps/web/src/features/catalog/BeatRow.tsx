import { Link } from 'react-router';
import type { BeatListItem } from '@beats/shared';
import { formatDuration, formatKeyLabel, formatMoney } from '../../lib/format';
import { MiniWave } from '../player/MiniWave';
import { PlayButton } from '../player/PlayButton';
import { usePlayerTime, useTrackStatus } from '../player/PlayerProvider';
import { AvailabilityBadge } from './Availability';
import s from './BeatRow.module.css';

/** Onda de la fila; solo la del beat en curso se suscribe al tiempo de reproducción (el resto no se re-renderiza). */
function RowWave({ peaks }: { peaks: number[] | null }) {
  return <MiniWave peaks={peaks} className={s.wave} />;
}

function CurrentRowWave({ peaks }: { peaks: number[] | null }) {
  const { currentTime, duration } = usePlayerTime();
  return <MiniWave peaks={peaks} progress={duration > 0 ? currentTime / duration : 0} active className={s.wave} />;
}

/**
 * Fila de la lista de pistas (como en un DAW): nº o LED, reproducir, título, BPM, tonalidad, duración, forma de onda
 * real y precio. Toda la fila enlaza a la ficha; los botones y etiquetas quedan por encima.
 */
export function BeatRow({ beat, index, queue }: { beat: BeatListItem; index: number; queue: BeatListItem[] }) {
  const { isCurrent, isPlaying } = useTrackStatus(beat.id);
  const key = formatKeyLabel(beat.keyRoot, beat.keyMode);
  const sold = beat.availability === 'sold_exclusive';
  return (
    <li className={[s.row, isCurrent && s.current, sold && s.sold].filter(Boolean).join(' ')}>
      <span className={`${s.index} mono`}>
        {isCurrent ? <span className={`led ${isPlaying ? 'led-on' : ''}`} aria-hidden="true" /> : String(index + 1).padStart(2, '0')}
      </span>
      <PlayButton track={beat} queue={queue} size={36} />
      <div className={s.info}>
        <div className={s.titleLine}>
          <Link to={`/beats/${beat.slug}`} className={s.title}>
            {beat.title}
          </Link>
          <AvailabilityBadge availability={beat.availability} />
        </div>
        <div className={s.sub}>
          {/* En móvil, los datos técnicos van en esta línea; en escritorio tienen columna propia. */}
          <span className={`${s.mobileSpecs} mono`}>
            {beat.bpm} BPM{key ? ` · ${key}` : ''} · {formatDuration(beat.durationSeconds)}
          </span>
          {beat.genre && <span className={s.genre}>{beat.genre.name}</span>}
          {beat.tags.slice(0, 3).map((t) => (
            <Link key={t.slug} to={`/beats?tag=${t.slug}`} className={s.tag}>
              #{t.name}
            </Link>
          ))}
        </div>
      </div>
      <span className={`${s.col} mono`}>
        <span className="visually-hidden">Tempo: </span>
        {beat.bpm}
        <span className="visually-hidden"> BPM</span>
      </span>
      <span className={`${s.col} mono`}>
        <span className="visually-hidden">Tonalidad: </span>
        {key ?? '—'}
      </span>
      <span className={`${s.col} ${s.muted} mono`}>
        <span className="visually-hidden">Duración: </span>
        {formatDuration(beat.durationSeconds)}
      </span>
      <span className={s.waveCell}>{isCurrent ? <CurrentRowWave peaks={beat.wavePeaks} /> : <RowWave peaks={beat.wavePeaks} />}</span>
      <span className={`${s.price} mono`}>
        {beat.priceFromCents !== null ? (
          <>
            <span className={s.from}>desde </span>
            {formatMoney(beat.priceFromCents)}
          </>
        ) : (
          <span className={s.from}>{sold ? 'Vendido' : 'No disponible'}</span>
        )}
      </span>
    </li>
  );
}

/** Cabecera de columnas (decorativa: cada fila ya nombra sus datos para lectores de pantalla). */
function ListHead() {
  return (
    <div className={s.head} aria-hidden="true">
      <span>#</span>
      <span />
      <span>Título</span>
      <span>BPM</span>
      <span>Tono</span>
      <span>Dur.</span>
      <span>Preview</span>
      <span className={s.headPrice}>Precio</span>
    </div>
  );
}

export function BeatList({ beats }: { beats: BeatListItem[] }) {
  return (
    <div>
      <ListHead />
      <ol className={s.list}>
        {beats.map((b, i) => (
          <BeatRow key={b.id} beat={b} index={i} queue={beats} />
        ))}
      </ol>
    </div>
  );
}
