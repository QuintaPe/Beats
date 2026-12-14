import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router';
import { FILE_TYPE_LABELS, FILE_TYPES, UPLOAD_RULES, type AdminBeat, type FileType, type PreviewGenerateInput } from '@beats/shared';
import { Button, ButtonLink } from '../../components/Button';
import { Alert, Badge, ErrorAlert, ErrorState, LoadingState } from '../../components/Feedback';
import { ConfirmDialog } from '../../components/Dialog';
import { Checkbox, Field, Input } from '../../components/Form';
import { useToast } from '../../components/Toast';
import a from '../../features/admin/admin.module.css';
import { adminKeys, useAdminBeat, useAdminLicenses } from '../../features/admin/api';
import { BeatInfoForm } from '../../features/admin/BeatInfoForm';
import { FileSlot } from '../../features/admin/FileSlot';
import { BeatStatusBadge, PreviewStatusBadge } from '../../features/admin/StatusBadge';
import { AvailabilityBadge } from '../../features/catalog/Availability';
import { PlayButton } from '../../features/player/PlayButton';
import { api, ApiError } from '../../lib/api';
import { centsToInput, formatDateTime, formatDuration, formatMoney, parseMoneyInput } from '../../lib/format';

const FILE_ACCEPT: Record<FileType, string> = {
  mp3: '.mp3,audio/mpeg',
  wav: '.wav,audio/wav,audio/x-wav',
  stems: '.zip,application/zip',
};

/** Tras cualquier cambio: se guarda el beat devuelto y se refrescan listados y problemas de publicación. */
function useBeatUpdater(id: string) {
  const qc = useQueryClient();
  return (beat: AdminBeat) => {
    qc.setQueryData<{ beat: AdminBeat; publishProblems: string[] }>(adminKeys.beat(id), (prev) => (prev ? { ...prev, beat } : prev));
    void qc.invalidateQueries({ queryKey: adminKeys.beat(id) });
    void qc.invalidateQueries({ queryKey: ['admin', 'beats'] });
    void qc.invalidateQueries({ queryKey: adminKeys.stats });
  };
}

function MediaPanel({ beat }: { beat: AdminBeat }) {
  const apply = useBeatUpdater(beat.id);
  const file = (t: FileType) => beat.files.find((f) => f.fileType === t) ?? null;
  return (
    <section className={a.panel} aria-labelledby="media-title">
      <div>
        <h2 id="media-title" className={a.panelTitle}>
          Portada y archivos
        </h2>
        <p className={a.sub}>Los originales se guardan en el almacenamiento privado y solo se entregan a compradores con licencia.</p>
      </div>
      <FileSlot
        label="Portada"
        kind="cover"
        accept={UPLOAD_RULES.cover.mimeTypes.join(',')}
        current={null}
        imageUrl={beat.coverUrl}
        onUploaded={async (assetId) => apply((await api.put<{ beat: AdminBeat }>(`/admin/beats/${beat.id}/cover`, { assetId })).beat)}
      />
      {FILE_TYPES.map((t) => (
        <FileSlot
          key={t}
          label={FILE_TYPE_LABELS[t]}
          kind={t === 'stems' ? 'stems' : 'audio'}
          accept={FILE_ACCEPT[t]}
          current={file(t)}
          onUploaded={async (assetId) => apply((await api.put<{ beat: AdminBeat }>(`/admin/beats/${beat.id}/files/${t}`, { assetId })).beat)}
          onRemove={async () => apply((await api.delete<{ beat: AdminBeat }>(`/admin/beats/${beat.id}/files/${t}`)).beat)}
        />
      ))}
    </section>
  );
}

function PreviewPanel({ beat }: { beat: AdminBeat }) {
  const apply = useBeatUpdater(beat.id);
  const toast = useToast();
  const [opts, setOpts] = useState({ start: '0', duration: '', interval: '30' });
  const [error, setError] = useState<unknown>(null);
  const [sending, setSending] = useState(false);
  const hasSource = beat.files.some((f) => f.fileType === 'wav' || f.fileType === 'mp3');

  const generate = async () => {
    setError(null);
    const body: PreviewGenerateInput = {
      startSeconds: Number(opts.start) || 0,
      durationSeconds: opts.duration.trim() ? Number(opts.duration) : null,
      tagIntervalSeconds: Number(opts.interval) || 30,
    };
    setSending(true);
    try {
      apply((await api.post<{ beat: AdminBeat }>(`/admin/beats/${beat.id}/preview`, body)).beat);
      toast('Generando la preview…');
    } catch (err) {
      setError(err);
    } finally {
      setSending(false);
    }
  };

  return (
    <section className={a.panel} aria-labelledby="preview-title">
      <div className={a.panelHead}>
        <h2 id="preview-title" className={a.panelTitle}>
          Preview protegida
        </h2>
        <PreviewStatusBadge status={beat.previewStatus} />
      </div>
      <p className={a.sub}>
        Se genera en el servidor a partir del WAV (o del MP3) en calidad reducida y con tu voice tag repetido. Es lo único que se reproduce en la web.
      </p>
      {beat.previewStatus === 'ready' && beat.previewUrl && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--s-3)' }}>
          <PlayButton track={beat} />
          <span className="mono">{formatDuration(beat.durationSeconds)}</span>
        </div>
      )}
      {beat.previewStatus === 'failed' && beat.previewError && <Alert tone="danger">{beat.previewError}</Alert>}
      {error instanceof ApiError && error.code === 'NO_VOICE_TAG' ? (
        <Alert tone="info">
          Antes de generar previews sube tu voice tag en{' '}
          <Link to="/admin/ajustes" style={{ textDecoration: 'underline' }}>
            Ajustes
          </Link>
          .
        </Alert>
      ) : (
        <ErrorAlert error={error} />
      )}
      <div className={a.formGrid}>
        <Field label="Inicio (s)">
          <Input type="number" min={0} value={opts.start} onChange={(e) => setOpts({ ...opts, start: e.target.value })} />
        </Field>
        <Field label="Duración (s)" hint="Vacío = beat completo" optional>
          <Input type="number" min={15} value={opts.duration} onChange={(e) => setOpts({ ...opts, duration: e.target.value })} />
        </Field>
        <Field label="Voice tag cada (s)">
          <Input type="number" min={10} max={120} value={opts.interval} onChange={(e) => setOpts({ ...opts, interval: e.target.value })} />
        </Field>
      </div>
      <div>
        <Button icon="refresh" onClick={() => void generate()} loading={sending || beat.previewStatus === 'processing'} disabled={!hasSource}>
          {beat.previewStatus === 'ready' ? 'Regenerar preview' : 'Generar preview'}
        </Button>
        {!hasSource && <p className={a.sub}>Sube primero el WAV o el MP3.</p>}
      </div>
    </section>
  );
}

type Row = { licenseId: string; name: string; isExclusive: boolean; enabled: boolean; price: string };

function LicensesPanel({ beat }: { beat: AdminBeat }) {
  const apply = useBeatUpdater(beat.id);
  const toast = useToast();
  const { data: licenses, isPending } = useAdminLicenses();
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState<unknown>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!licenses) return;
    setRows(
      licenses
        .filter((l) => l.isActive || beat.licenses.some((b) => b.licenseId === l.id))
        .map((l) => {
          const current = beat.licenses.find((b) => b.licenseId === l.id);
          return {
            licenseId: l.id,
            name: l.name,
            isExclusive: l.isExclusive,
            enabled: current?.isEnabled ?? false,
            price: centsToInput(current?.priceCents ?? l.defaultPriceCents),
          };
        }),
    );
  }, [licenses, beat.licenses]);

  const save = async () => {
    setError(null);
    const payload = [];
    for (const r of rows) {
      const exists = beat.licenses.some((b) => b.licenseId === r.licenseId);
      if (!r.enabled && !exists) continue;
      const cents = parseMoneyInput(r.price);
      if (cents === null) return setError(new ApiError(400, 'VALIDATION_ERROR', `Precio no válido en «${r.name}»`));
      payload.push({ licenseId: r.licenseId, priceCents: cents, isEnabled: r.enabled });
    }
    setSaving(true);
    try {
      apply((await api.put<{ beat: AdminBeat }>(`/admin/beats/${beat.id}/licenses`, { licenses: payload })).beat);
      toast('Licencias y precios guardados');
    } catch (err) {
      setError(err);
    } finally {
      setSaving(false);
    }
  };

  const update = (i: number, patch: Partial<Row>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  return (
    <section className={a.panel} aria-labelledby="lic-title">
      <div>
        <h2 id="lic-title" className={a.panelTitle}>
          Licencias y precios
        </h2>
        <p className={a.sub}>Activa las licencias que se venden para este beat. El precio inicial es el de la licencia; puedes ajustarlo aquí.</p>
      </div>
      {isPending ? (
        <LoadingState />
      ) : (
        <div className={a.tableWrap}>
          <table className={a.table}>
            <thead>
              <tr>
                <th scope="col">Venta</th>
                <th scope="col">Licencia</th>
                <th scope="col">Precio (€)</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.licenseId}>
                  <td>
                    <Checkbox
                      label={<span className="visually-hidden">Vender {r.name}</span>}
                      checked={r.enabled}
                      onChange={(e) => update(i, { enabled: e.target.checked })}
                    />
                  </td>
                  <td>
                    <span className={a.nameWithBadge}>
                      {r.name} {r.isExclusive && <Badge tone="accent">Exclusiva</Badge>}
                    </span>
                  </td>
                  <td style={{ width: 140 }}>
                    <Input
                      inputMode="decimal"
                      aria-label={`Precio de ${r.name}`}
                      value={r.price}
                      onChange={(e) => update(i, { price: e.target.value })}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <ErrorAlert error={error} />
      <div>
        <Button variant="primary" onClick={() => void save()} loading={saving} disabled={isPending}>
          Guardar licencias
        </Button>
      </div>
    </section>
  );
}

/** Reservas de exclusiva y beats vendidos en exclusiva: acciones manuales del admin (ADR-0010). */
function AvailabilityPanel({ beat }: { beat: AdminBeat }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<unknown>(null);
  if (beat.availability === 'available') return null;
  const reserved = beat.availability === 'reserved';

  const run = async () => {
    setRunning(true);
    setError(null);
    try {
      await api.post(`/admin/beats/${beat.id}/${reserved ? 'release-reservation' : 'restore-availability'}`);
      toast(reserved ? 'Reserva liberada: el pago en curso se ha cancelado' : 'El beat vuelve a estar a la venta');
      void qc.invalidateQueries({ queryKey: ['admin'] });
    } catch (err) {
      setError(err);
    } finally {
      setRunning(false);
      setOpen(false);
    }
  };

  return (
    <section className={a.panel} aria-labelledby="availability-title">
      <div className={a.panelHead}>
        <h2 id="availability-title" className={a.panelTitle}>
          Disponibilidad
        </h2>
        <AvailabilityBadge availability={beat.availability} />
      </div>
      {error != null && <ErrorAlert error={error} />}
      <p className={a.muted}>
        {reserved
          ? `Un cliente está pagando la licencia exclusiva. La reserva caduca sola el ${formatDateTime(beat.reservedUntil)}.`
          : 'Vendido en exclusiva. Si la venta se reembolsó, puedes volver a ponerlo a la venta.'}
      </p>
      <div>
        <Button variant={reserved ? 'danger' : 'secondary'} onClick={() => setOpen(true)}>
          {reserved ? 'Liberar reserva' : 'Volver a poner a la venta'}
        </Button>
      </div>
      <ConfirmDialog
        open={open}
        title={reserved ? '¿Liberar la reserva?' : '¿Volver a poner a la venta?'}
        confirmLabel={reserved ? 'Liberar' : 'Poner a la venta'}
        tone={reserved ? 'danger' : 'primary'}
        loading={running}
        onConfirm={() => void run()}
        onCancel={() => setOpen(false)}
      >
        {reserved
          ? 'Se cancelará el pago en curso del cliente. Si aun así llegara a completarlo, solo se le entregaría si el beat sigue libre; si no, se le reembolsa automáticamente.'
          : 'Solo es posible si no queda ninguna licencia exclusiva vigente para este beat.'}
      </ConfirmDialog>
    </section>
  );
}

type Action = 'publish' | 'unpublish' | 'archive' | 'delete';

const ACTIONS: Record<Action, { title: string; body: string; confirm: string; tone: 'primary' | 'danger' }> = {
  publish: { title: 'Publicar beat', body: 'Aparecerá en el catálogo y podrá comprarse.', confirm: 'Publicar', tone: 'primary' },
  unpublish: {
    title: 'Retirar del catálogo',
    body: 'Volverá a borrador. Las licencias ya vendidas siguen siendo válidas.',
    confirm: 'Pasar a borrador',
    tone: 'primary',
  },
  archive: {
    title: 'Archivar beat',
    body: 'Deja de mostrarse y de venderse. Los compradores conservan sus descargas.',
    confirm: 'Archivar',
    tone: 'danger',
  },
  delete: {
    title: 'Eliminar beat',
    body: 'Se borrará definitivamente junto con sus archivos. Solo es posible si nunca se ha vendido.',
    confirm: 'Eliminar',
    tone: 'danger',
  },
};

function StatusPanel({ beat, problems }: { beat: AdminBeat; problems: string[] }) {
  const apply = useBeatUpdater(beat.id);
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const [pending, setPending] = useState<Action | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const run = async () => {
    if (!pending) return;
    setRunning(true);
    setError(null);
    try {
      if (pending === 'delete') {
        await api.delete(`/admin/beats/${beat.id}`);
        qc.removeQueries({ queryKey: adminKeys.beat(beat.id) });
        void qc.invalidateQueries({ queryKey: ['admin'] });
        toast('Beat eliminado');
        navigate('/admin/beats', { replace: true });
        return;
      }
      apply((await api.post<{ beat: AdminBeat }>(`/admin/beats/${beat.id}/${pending}`)).beat);
      toast(pending === 'publish' ? 'Beat publicado' : pending === 'archive' ? 'Beat archivado' : 'Beat pasado a borrador');
      setPending(null);
    } catch (err) {
      setError(err);
      setPending(null);
    } finally {
      setRunning(false);
    }
  };

  return (
    <section className={a.panel} aria-labelledby="status-title">
      <div className={a.panelHead}>
        <h2 id="status-title" className={a.panelTitle}>
          Publicación
        </h2>
        <BeatStatusBadge status={beat.status} />
      </div>
      {beat.status !== 'published' && problems.length > 0 && (
        <Alert tone="info">
          <div style={{ display: 'grid', gap: 'var(--s-2)' }}>
            <strong>Para publicar falta:</strong>
            <ul style={{ paddingLeft: 'var(--s-5)' }}>
              {problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </div>
        </Alert>
      )}
      <ErrorAlert error={error} />
      <dl className={a.figures}>
        <div>
          <dt>Escuchas</dt>
          <dd className="tnum">{beat.playCount}</dd>
        </div>
        <div>
          <dt>Ventas</dt>
          <dd className="tnum">{beat.salesCount}</dd>
        </div>
        <div>
          <dt>Desde</dt>
          <dd className="tnum">
            {beat.licenses.filter((l) => l.isEnabled).length
              ? formatMoney(Math.min(...beat.licenses.filter((l) => l.isEnabled).map((l) => l.priceCents)))
              : '—'}
          </dd>
        </div>
      </dl>
      <div className={a.actions}>
        {beat.status !== 'published' && (
          <Button variant="primary" onClick={() => setPending('publish')} disabled={problems.length > 0}>
            Publicar
          </Button>
        )}
        {beat.status === 'published' && (
          <>
            <ButtonLink to={`/beats/${beat.slug}`} variant="secondary" icon="external" target="_blank">
              Ver en la web
            </ButtonLink>
            <Button onClick={() => setPending('unpublish')}>Pasar a borrador</Button>
          </>
        )}
        {beat.status !== 'archived' && (
          <Button variant="ghost" onClick={() => setPending('archive')}>
            Archivar
          </Button>
        )}
      </div>
      {beat.salesCount === 0 && (
        <div className={a.danger}>
          <span className={a.muted}>Solo mientras no se haya vendido.</span>
          <Button variant="danger" size="sm" icon="trash" onClick={() => setPending('delete')}>
            Eliminar
          </Button>
        </div>
      )}
      {pending && (
        <ConfirmDialog
          open
          title={ACTIONS[pending].title}
          confirmLabel={ACTIONS[pending].confirm}
          tone={ACTIONS[pending].tone}
          loading={running}
          onConfirm={() => void run()}
          onCancel={() => setPending(null)}
        >
          «{beat.title}». {ACTIONS[pending].body}
        </ConfirmDialog>
      )}
    </section>
  );
}

export default function BeatEditPage() {
  const { id = '' } = useParams();
  const { data, isPending, isError, error, refetch } = useAdminBeat(id);
  const apply = useBeatUpdater(id);
  const toast = useToast();

  if (isPending) return <LoadingState />;
  if (isError) return <ErrorState error={error} onRetry={() => void refetch()} />;
  const { beat, publishProblems } = data;

  return (
    <>
      <div className={a.head}>
        <div>
          <Link to="/admin/beats" className={a.muted}>
            ← Beats
          </Link>
          <h1 className={a.title}>{beat.title}</h1>
          <div style={{ display: 'flex', gap: 'var(--s-2)', marginTop: 'var(--s-2)' }}>
            <BeatStatusBadge status={beat.status} />
            <AvailabilityBadge availability={beat.availability} />
          </div>
        </div>
      </div>
      <div className={a.grid2}>
        <div className={a.stack}>
          <section className={a.panel} aria-labelledby="info-title">
            <h2 id="info-title" className={a.panelTitle}>
              Información
            </h2>
            <BeatInfoForm
              key={beat.id}
              beat={beat}
              submitLabel="Guardar cambios"
              onSubmit={async (input) => {
                apply((await api.patch<{ beat: AdminBeat }>(`/admin/beats/${beat.id}`, input)).beat);
                toast('Cambios guardados');
              }}
            />
          </section>
          <LicensesPanel beat={beat} />
        </div>
        <div className={a.stack}>
          <StatusPanel beat={beat} problems={publishProblems} />
          <AvailabilityPanel beat={beat} />
          <MediaPanel beat={beat} />
          <PreviewPanel beat={beat} />
        </div>
      </div>
    </>
  );
}
