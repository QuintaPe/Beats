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

/** Ecualizador animado junto al título del beat que suena (quieto en pausa). */
export function Equalizer({ playing }: { playing: boolean }) {
  return (
    <span className={`eq ${playing ? '' : 'eq-paused'}`} aria-hidden="true">
      <span />
      <span />
      <span />
    </span>
  );
}

/**
 * Fila de la lista de pistas, como en una plataforma de música: portada con el botón de reproducir encima, título,
 * BPM, tonalidad, duración, forma de onda real y precio. Toda la fila enlaza a la ficha; botones y etiquetas quedan
 * por encima.
 */
export function BeatRow({ beat, queue }: { beat: BeatListItem; queue: BeatListItem[] }) {
  const { isCurrent, isPlaying } = useTrackStatus(beat.id);
  const key = formatKeyLabel(beat.keyRoot, beat.keyMode);
  const sold = beat.availability === 'sold_exclusive';
  return (
    <li className={[s.row, isCurrent && s.current, sold && s.sold].filter(Boolean).join(' ')}>
      <div className={s.art}>
        {beat.coverUrl && <img src={beat.coverUrl} alt="" loading="lazy" decoding="async" width={56} height={56} />}
        <span className={s.artPlay}>
          <PlayButton track={beat} queue={queue} size={34} />
        </span>
      </div>
      <div className={s.info}>
        <div className={s.titleLine}>
          {isCurrent && <Equalizer playing={isPlaying} />}
          <Link to={`/beats/${beat.slug}`} className={s.title}>
            {beat.title}
          </Link>
          <AvailabilityBadge availability={beat.availability} />
        </div>
        <div className={s.sub}>
          {/* En móvil, los datos técnicos van en esta línea; en escritorio tienen columna propia. */}
          <span className={`${s.mobileSpecs} tnum`}>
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
      <span className={`${s.col} tnum`}>
        <span className="visually-hidden">Tempo: </span>
        {beat.bpm}
        <span className="visually-hidden"> BPM</span>
      </span>
      <span className={`${s.col} tnum`}>
        <span className="visually-hidden">Tonalidad: </span>
        {key ?? '—'}
      </span>
      <span className={`${s.col} ${s.muted} tnum`}>
        <span className="visually-hidden">Duración: </span>
        {formatDuration(beat.durationSeconds)}
      </span>
      <span className={s.waveCell}>{isCurrent ? <CurrentRowWave peaks={beat.wavePeaks} /> : <RowWave peaks={beat.wavePeaks} />}</span>
      <span className={`${s.price} tnum`}>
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
      <span />
      <span>Título</span>
      <span>BPM</span>
      <span>Tono</span>
      <span>Duración</span>
      <span>Escucha</span>
      <span className={s.headPrice}>Precio</span>
    </div>
  );
}

export function BeatList({ beats }: { beats: BeatListItem[] }) {
  return (
    <div>
      <ListHead />
      <ol className={s.list}>
        {beats.map((b) => (
          <BeatRow key={b.id} beat={b} queue={beats} />
        ))}
      </ol>
    </div>
  );
}
