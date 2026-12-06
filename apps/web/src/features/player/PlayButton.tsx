import { Icon } from '../../components/Icon';
import { usePlayer, useTrackStatus, type Track } from './PlayerProvider';
import s from './PlayButton.module.css';

interface Props {
  track: Track;
  queue?: Track[];
  size?: number;
  overlay?: boolean;
}

export function PlayButton({ track, queue, size = 44, overlay }: Props) {
  const { toggle } = usePlayer();
  const { isPlaying, isLoading, isCurrent } = useTrackStatus(track.id);
  const disabled = !track.previewUrl;
  const label = disabled ? `${track.title}: preview no disponible` : `${isPlaying ? 'Pausar' : 'Reproducir'} ${track.title}`;
  return (
    <button
      type="button"
      className={[s.button, isCurrent && s.active, overlay && !isCurrent && s.overlay].filter(Boolean).join(' ')}
      style={{ ['--size' as string]: `${size}px` }}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        toggle(track, queue);
      }}
      disabled={disabled}
      aria-label={label}
      aria-pressed={isPlaying}
      title={disabled ? 'Preview no disponible' : undefined}
    >
      <Icon name={isPlaying ? 'pause' : 'play'} size={Math.round(size * 0.42)} />
      {isLoading && <span className={s.ring} aria-hidden="true" />}
    </button>
  );
}
