import { Link } from 'react-router';
import type { BeatListItem } from '@beats/shared';
import { formatKeyLabel, formatMoney } from '../../lib/format';
import { PlayButton } from '../player/PlayButton';
import { useTrackStatus } from '../player/PlayerProvider';
import { AvailabilityBadge } from './Availability';
import { Equalizer } from './BeatRow';
import s from './BeatCard.module.css';

export function BeatCard({ beat, queue }: { beat: BeatListItem; queue: BeatListItem[] }) {
  const { isCurrent, isPlaying } = useTrackStatus(beat.id);
  const key = formatKeyLabel(beat.keyRoot, beat.keyMode);
  return (
    <li className={[s.card, isCurrent && s.current].filter(Boolean).join(' ')}>
      <div className={s.art}>
        {beat.coverUrl && <img src={beat.coverUrl} alt="" loading="lazy" decoding="async" />}
        <span className={s.badge}>
          <AvailabilityBadge availability={beat.availability} />
        </span>
        <span className={s.play}>
          <PlayButton track={beat} queue={queue} size={52} overlay />
        </span>
      </div>
      <div className={s.titleLine}>
        {isCurrent && <Equalizer playing={isPlaying} />}
        <Link to={`/beats/${beat.slug}`} className={s.title}>
          {beat.title}
        </Link>
      </div>
      <div className={`${s.meta} tnum`}>
        <span>
          {beat.bpm} BPM{key ? ` · ${key}` : ''}
        </span>
        {beat.priceFromCents !== null && <span className={s.price}>{formatMoney(beat.priceFromCents)}</span>}
      </div>
    </li>
  );
}

/** `shelf`: una sola fila de hasta 4 portadas que ocupa todo el ancho (portada). */
export function BeatGrid({ beats, shelf }: { beats: BeatListItem[]; shelf?: boolean }) {
  return (
    <ul className={shelf ? `${s.grid} ${s.shelf}` : s.grid}>
      {beats.map((b) => (
        <BeatCard key={b.id} beat={b} queue={beats} />
      ))}
    </ul>
  );
}
