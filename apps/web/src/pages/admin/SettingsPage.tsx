import { useQueryClient } from '@tanstack/react-query';
import { UPLOAD_RULES, siteSettingsSchema, type SiteSettings } from '@beats/shared';
import { Button } from '../../components/Button';
import { ErrorState, LoadingState } from '../../components/Feedback';
import { Field, FormError, Input } from '../../components/Form';
import { useToast } from '../../components/Toast';
import a from '../../features/admin/admin.module.css';
import { adminKeys, useAdminSettings } from '../../features/admin/api';
import { FileSlot } from '../../features/admin/FileSlot';
import { api } from '../../lib/api';
import { useSettingsForm } from '../../features/admin/useSettingsForm';

const SOCIALS: { key: keyof SiteSettings; label: string }[] = [
  { key: 'instagramUrl', label: 'Instagram' },
  { key: 'youtubeUrl', label: 'YouTube' },
  { key: 'spotifyUrl', label: 'Spotify' },
  { key: 'soundcloudUrl', label: 'SoundCloud' },
  { key: 'tiktokUrl', label: 'TikTok' },
];

function SettingsForm({ initial }: { initial: SiteSettings }) {
  const { form, text } = useSettingsForm(siteSettingsSchema, initial, { saved: 'Ajustes guardados' });
  const { errors } = form;

  return (
    <form onSubmit={form.handleSubmit} noValidate className={a.panel}>
      <h2 className={a.panelTitle}>Textos de la web</h2>
      <FormError>{form.formError}</FormError>
      <Field label="Nombre artístico" error={errors.producerName} hint="Aparece en la cabecera, el título de las páginas, los correos y las imágenes para redes.">
        <Input {...text('producerName')} />
      </Field>
      <h2 className={`${a.panelTitle} ${a.subsection}`}>Redes sociales</h2>
      <div className={a.formGrid}>
        {SOCIALS.map((s) => (
          <Field key={s.key} label={s.label} error={errors[s.key]} optional>
            <Input type="url" placeholder="https://" {...text(s.key)} />
          </Field>
        ))}
      </div>
      <div>
        <Button type="submit" variant="primary" loading={form.submitting}>
          Guardar ajustes
        </Button>
      </div>
    </form>
  );
}

export default function SettingsPage() {
  const { data, isPending, isError, error, refetch } = useAdminSettings();
  const qc = useQueryClient();
  const toast = useToast();
  if (isPending) return <LoadingState />;
  if (isError) return <ErrorState error={error} onRetry={() => void refetch()} />;
  return (
    <>
      <div className={a.head}>
        <div>
          <h1 className={a.title}>Ajustes</h1>
        </div>
      </div>
      <div className={a.grid2}>
        <SettingsForm initial={data.settings} />
        <section className={a.panel} aria-labelledby="vt-title">
          <div>
            <h2 id="vt-title" className={a.panelTitle}>
              Voice tag
            </h2>
            <p className={a.sub}>
              Audio corto (MP3 o WAV) que se mezcla periódicamente en las previews para protegerlas. Al cambiarlo, regenera las previews de los beats
              que quieras actualizar.
            </p>
          </div>
          <FileSlot
            label="Voice tag"
            kind="voice_tag"
            accept={UPLOAD_RULES.voice_tag.mimeTypes.join(',')}
            current={data.voiceTag}
            onUploaded={async (assetId) => {
              await api.put('/admin/settings/voice-tag', { assetId });
              await qc.invalidateQueries({ queryKey: adminKeys.settings });
              toast('Voice tag actualizado');
            }}
          />
        </section>
      </div>
    </>
  );
}
