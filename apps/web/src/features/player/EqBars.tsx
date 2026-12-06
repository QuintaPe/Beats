import s from './EqBars.module.css';

/** Indicador tipo vúmetro del beat que suena. */
export function EqBars({ paused }: { paused?: boolean }) {
  return (
    <span className={[s.bars, paused && s.paused].filter(Boolean).join(' ')} aria-hidden="true">
      <span />
      <span />
      <span />
    </span>
  );
}
