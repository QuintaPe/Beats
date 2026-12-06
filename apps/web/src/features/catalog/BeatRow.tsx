import { Link } from 'react-router';
import type { BeatListItem } from '@beats/shared';
import { formatDuration, formatKeyLabel, formatMoney } from '../../lib/format';
import { EqBars } from '../player/EqBars';
import { PlayButton } from '../player/PlayButton';
import { useTrackStatus } from '../player/PlayerProvider';
import { AvailabilityBadge } from './Availability';
import s from './BeatRow.module.css';

/** Fila de tracklist: el formato estándar de las tiendas de beats, con reproducción in situ. */
export function BeatRow({ beat, index, queue }: { beat: BeatListItem; index: number; queue: BeatListItem[] }) {
  const { isCurrent, isPlaying } = useTrackStatus(beat.id);
  const key = formatKeyLabel(beat.keyRoot, beat.keyMode);
  return (
    <li className={[s.row, isCurrent && s.current].filter(Boolean).join(' ')}>
      <span className={`${s.index} mono`}>{isCurrent ? <EqBars paused={!isPlaying} /> : index + 1}</span>
      <div className={s.cover}>
        {beat.coverUrl && <img src={beat.coverUrl} alt="" loading="lazy" decoding="async" width={56} height={56} />}
        <span className={s.coverButton} style={{ zIndex: 1 }}>
          <PlayButton track={beat} queue={queue} size={36} overlay />
        </span>
      </div>
      <div className={s.info}>
        <div className={s.titleLine}>
          <Link to={`/beats/${beat.slug}`} className={s.title}>
            {beat.title}
          </Link>
          <AvailabilityBadge availability={beat.availability} />
        </div>
        <div className={`${s.specs} mono`}>
          <span>{beat.bpm} BPM</span>
          {key && <span>{key}</span>}
          {beat.genre && <span>{beat.genre.name}</span>}
        </div>
      </div>
      <div className={s.tags}>
        {beat.tags.slice(0, 3).map((t) => (
          <Link key={t.slug} to={`/beats?tag=${t.slug}`} className={s.tag}>
            #{t.name}
          </Link>
        ))}
      </div>
      <div className={s.end}>
        <span className={s.price}>
          {beat.priceFromCents !== null ? (
            <>
              <span className={`${s.from} ${s.fromLabel}`}>desde</span>
              {formatMoney(beat.priceFromCents)}
            </>
          ) : (
            <span className={s.from}>No disponible</span>
          )}
        </span>
        <span className={`${s.duration} mono`}>{formatDuration(beat.durationSeconds)}</span>
      </div>
    </li>
  );
}

export function BeatList({ beats }: { beats: BeatListItem[] }) {
  return (
    <ol className={s.list}>
      {beats.map((b, i) => (
        <BeatRow key={b.id} beat={b} index={i} queue={beats} />
      ))}
    </ol>
  );
}
