import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { BeatListItem } from '@beats/shared';
import { api } from '../../lib/api';

/**
 * Reproductor global (docs/02 §5).
 * - Un único HTMLAudioElement que vive fuera del árbol de rutas: la música no se corta al navegar.
 * - Solo reproduce previews (archivos con voice tag del bucket público), nunca originales.
 * - El tiempo de reproducción va en un contexto aparte para que solo la barra de progreso se re-renderice 4 veces/s.
 * - Cuenta una reproducción tras 10 s de escucha real del mismo beat (las demos de productos no cuentan).
 */
export type Track = Pick<BeatListItem, 'id' | 'slug' | 'title' | 'coverUrl' | 'previewUrl' | 'durationSeconds'> &
  Partial<Pick<BeatListItem, 'bpm' | 'keyRoot' | 'keyMode' | 'wavePeaks'>> & {
    /** Demo de un producto digital (Fase 9): enlaza a su ficha y muestra `subtitle` en lugar de BPM y tonalidad. */
    kind?: 'beat' | 'product';
    subtitle?: string;
  };

interface PlayerState {
  track: Track | null;
  isPlaying: boolean;
  isLoading: boolean;
  error: string | null;
  volume: number;
  muted: boolean;
  hasNext: boolean;
  hasPrev: boolean;
}

interface PlayerActions {
  /** Reproduce (o pausa si ya suena) un beat; `queue` define la lista para siguiente/anterior. */
  toggle: (track: Track, queue?: Track[]) => void;
  play: () => void;
  pause: () => void;
  seek: (seconds: number) => void;
  setVolume: (v: number) => void;
  toggleMute: () => void;
  next: () => void;
  prev: () => void;
}

interface PlayerTime {
  currentTime: number;
  duration: number;
}

const StateCtx = createContext<(PlayerState & PlayerActions) | null>(null);
const TimeCtx = createContext<PlayerTime>({ currentTime: 0, duration: 0 });

const VOLUME_KEY = 'beats.player.volume';
const COUNT_AFTER_SECONDS = 10;

export function PlayerProvider({ children }: { children: ReactNode }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const queueRef = useRef<Track[]>([]);
  const listenedRef = useRef({ id: '', seconds: 0, last: 0, counted: false });

  const [track, setTrack] = useState<Track | null>(null);
  const [isPlaying, setPlaying] = useState(false);
  const [isLoading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [volume, setVolumeState] = useState(() => {
    const v = Number(localStorage.getItem(VOLUME_KEY));
    return Number.isFinite(v) && v > 0 && v <= 1 ? v : 0.8;
  });
  const [muted, setMuted] = useState(false);
  const [time, setTime] = useState<PlayerTime>({ currentTime: 0, duration: 0 });

  if (!audioRef.current && typeof Audio !== 'undefined') {
    audioRef.current = new Audio();
    audioRef.current.preload = 'none';
  }

  const startTrack = useCallback((t: Track) => {
    const audio = audioRef.current;
    if (!audio || !t.previewUrl) return;
    setTrack(t);
    setError(null);
    setTime({ currentTime: 0, duration: t.durationSeconds ?? 0 });
    listenedRef.current = { id: t.id, seconds: 0, last: 0, counted: t.kind === 'product' };
    audio.src = t.previewUrl;
    audio.play().catch((err: Error) => {
      if (err.name !== 'AbortError') setError('No se pudo reproducir la preview');
    });
  }, []);

  const indexInQueue = (id: string | undefined) => queueRef.current.findIndex((q) => q.id === id);

  const next = useCallback(() => {
    const i = indexInQueue(track?.id);
    const n = queueRef.current[i + 1];
    if (n) startTrack(n);
  }, [track, startTrack]);

  const prev = useCallback(() => {
    const audio = audioRef.current;
    if (audio && audio.currentTime > 3) {
      audio.currentTime = 0;
      return;
    }
    const p = queueRef.current[indexInQueue(track?.id) - 1];
    if (p) startTrack(p);
  }, [track, startTrack]);

  // Eventos del elemento de audio → estado de React.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    const onWaiting = () => setLoading(true);
    const onPlaying = () => setLoading(false);
    const onError = () => {
      setLoading(false);
      setPlaying(false);
      if (audio.src) setError('No se pudo cargar la preview');
    };
    const onTime = () => {
      setTime({ currentTime: audio.currentTime, duration: Number.isFinite(audio.duration) ? audio.duration : 0 });
      const l = listenedRef.current;
      const delta = audio.currentTime - l.last;
      if (delta > 0 && delta < 1.5) l.seconds += delta; // los saltos con la barra no cuentan como escucha
      l.last = audio.currentTime;
      if (!l.counted && l.seconds >= COUNT_AFTER_SECONDS) {
        l.counted = true;
        api.post(`/catalog/beats/${l.id}/play`).catch(() => undefined);
      }
    };
    const onEnded = () => {
      setPlaying(false);
      document.dispatchEvent(new CustomEvent('beats:player-ended'));
    };
    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('waiting', onWaiting);
    audio.addEventListener('playing', onPlaying);
    audio.addEventListener('canplay', onPlaying);
    audio.addEventListener('error', onError);
    audio.addEventListener('timeupdate', onTime);
    audio.addEventListener('loadedmetadata', onTime);
    audio.addEventListener('ended', onEnded);
    return () => {
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('waiting', onWaiting);
      audio.removeEventListener('playing', onPlaying);
      audio.removeEventListener('canplay', onPlaying);
      audio.removeEventListener('error', onError);
      audio.removeEventListener('timeupdate', onTime);
      audio.removeEventListener('loadedmetadata', onTime);
      audio.removeEventListener('ended', onEnded);
    };
  }, []);

  // Al terminar, pasa al siguiente de la lista.
  useEffect(() => {
    const onEnded = () => next();
    document.addEventListener('beats:player-ended', onEnded);
    return () => document.removeEventListener('beats:player-ended', onEnded);
  }, [next]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = volume;
    audio.muted = muted;
    localStorage.setItem(VOLUME_KEY, String(volume));
  }, [volume, muted]);

  // Controles del sistema (pantalla de bloqueo, teclas multimedia).
  useEffect(() => {
    if (!('mediaSession' in navigator) || !track) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: track.title,
      artwork: track.coverUrl ? [{ src: track.coverUrl, sizes: '512x512' }] : [],
    });
    navigator.mediaSession.setActionHandler('play', () => void audioRef.current?.play());
    navigator.mediaSession.setActionHandler('pause', () => audioRef.current?.pause());
    navigator.mediaSession.setActionHandler('nexttrack', next);
    navigator.mediaSession.setActionHandler('previoustrack', prev);
  }, [track, next, prev]);

  const toggle = useCallback(
    (t: Track, queue?: Track[]) => {
      const audio = audioRef.current;
      if (!audio) return;
      if (queue) queueRef.current = queue.filter((q) => q.previewUrl);
      if (track?.id === t.id) {
        if (audio.paused) void audio.play();
        else audio.pause();
        return;
      }
      startTrack(t);
    },
    [track, startTrack],
  );

  const hasNext = track ? indexInQueue(track.id) >= 0 && indexInQueue(track.id) < queueRef.current.length - 1 : false;
  const hasPrev = track ? indexInQueue(track.id) > 0 : false;

  const value = useMemo(
    () => ({
      track,
      isPlaying,
      isLoading,
      error,
      volume,
      muted,
      hasNext,
      hasPrev,
      toggle,
      next,
      prev,
      play: () => void audioRef.current?.play(),
      pause: () => audioRef.current?.pause(),
      seek: (s: number) => {
        if (audioRef.current) audioRef.current.currentTime = s;
      },
      setVolume: (v: number) => {
        setVolumeState(Math.min(1, Math.max(0, v)));
        setMuted(false);
      },
      toggleMute: () => setMuted((m) => !m),
    }),
    [track, isPlaying, isLoading, error, volume, muted, hasNext, hasPrev, toggle, next, prev],
  );

  return (
    <StateCtx.Provider value={value}>
      <TimeCtx.Provider value={time}>{children}</TimeCtx.Provider>
    </StateCtx.Provider>
  );
}

export function usePlayer() {
  const ctx = useContext(StateCtx);
  if (!ctx) throw new Error('usePlayer fuera de PlayerProvider');
  return ctx;
}

export const usePlayerTime = () => useContext(TimeCtx);

/** Estado de un beat concreto en el reproductor (para sus botones). */
export function useTrackStatus(id: string) {
  const p = usePlayer();
  const isCurrent = p.track?.id === id;
  return { isCurrent, isPlaying: isCurrent && p.isPlaying, isLoading: isCurrent && p.isLoading };
}
