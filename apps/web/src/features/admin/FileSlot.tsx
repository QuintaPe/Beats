import { useRef, useState } from 'react';
import type { AssetKind } from '@beats/shared';
import { Button } from '../../components/Button';
import { Icon } from '../../components/Icon';
import { errorMessage } from '../../lib/api';
import { formatBytes } from '../../lib/format';
import s from './FileSlot.module.css';
import { optimizeCover, uploadAsset } from './upload';

interface Props {
  label: string;
  kind: AssetKind;
  accept: string;
  current: { filename: string | null; sizeBytes: number } | null;
  imageUrl?: string | null;
  /** Asigna el asset recién subido (p. ej. PUT /admin/beats/:id/files/wav). */
  onUploaded: (assetId: string) => Promise<unknown>;
  onRemove?: () => Promise<unknown>;
}

/** Ranura de archivo: muestra el actual, sube uno nuevo con progreso y permite quitarlo. */
export function FileSlot({ label, kind, accept, current, imageUrl, onUploaded, onRemove }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const busy = progress !== null || removing;

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setProgress(0);
    try {
      const prepared = kind === 'cover' ? await optimizeCover(file) : file;
      const assetId = await uploadAsset(kind, prepared, setProgress);
      await onUploaded(assetId);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setProgress(null);
      if (input.current) input.current.value = '';
    }
  };

  const remove = async () => {
    if (!onRemove) return;
    setRemoving(true);
    setError(null);
    try {
      await onRemove();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setRemoving(false);
    }
  };

  return (
    <div className={s.slot}>
      <span className={s.icon} aria-hidden="true">
        {imageUrl ? <img src={imageUrl} alt="" /> : <Icon name={kind === 'cover' ? 'grid' : 'file'} size={18} />}
      </span>
      <div className={s.body}>
        <strong>{label}</strong>
        {progress !== null ? (
          <>
            <span className={s.name}>Subiendo… {Math.round(progress * 100)} %</span>
            <div className={s.progress} role="progressbar" aria-label={`Subiendo ${label}`} aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100}>
              <span style={{ width: `${progress * 100}%` }} />
            </div>
          </>
        ) : current ? (
          <span className={s.name}>
            {current.filename ?? 'Archivo'} · {formatBytes(current.sizeBytes)}
          </span>
        ) : (
          // La portada solo trae su URL (sin nombre ni tamaño): si hay imagen, está subida.
          <span className={s.name}>{imageUrl ? 'Imagen subida' : 'Sin archivo'}</span>
        )}
        {error && (
          <span className={s.error} role="alert">
            {error}
          </span>
        )}
      </div>
      <div className={s.actions}>
        <input ref={input} type="file" accept={accept} hidden onChange={(e) => void pick(e.target.files?.[0])} />
        <Button size="sm" icon="upload" onClick={() => input.current?.click()} disabled={busy}>
          {current || imageUrl ? 'Reemplazar' : 'Subir'}
        </Button>
        {onRemove && current && (
          <Button size="sm" variant="ghost" icon="trash" aria-label={`Quitar ${label}`} onClick={() => void remove()} loading={removing} disabled={busy} />
        )}
      </div>
    </div>
  );
}
