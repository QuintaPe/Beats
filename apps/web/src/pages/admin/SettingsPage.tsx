import { useQueryClient } from '@tanstack/react-query';
import { UPLOAD_RULES, siteSettingsSchema, type SiteSettings } from '@beats/shared';
import { Button } from '../../components/Button';
import { ErrorState, LoadingState } from '../../components/Feedback';
import { Field, FormError, Input, Textarea } from '../../components/Form';
import { useToast } from '../../components/Toast';
import a from '../../features/admin/admin.module.css';
import { adminKeys, useAdminSettings } from '../../features/admin/api';
import { FileSlot } from '../../features/admin/FileSlot';
import { api } from '../../lib/api';
import { useForm } from '../../lib/useForm';

const SOCIALS: { key: keyof SiteSettings; label: string }[] = [
  { key: 'instagramUrl', label: 'Instagram' },
  { key: 'youtubeUrl', label: 'YouTube' },
  { key: 'spotifyUrl', label: 'Spotify' },
  { key: 'soundcloudUrl', label: 'SoundCloud' },
  { key: 'tiktokUrl', label: 'TikTok' },
];

function SettingsForm({ initial }: { initial: SiteSettings }) {
  const qc = useQueryClient();
  const toast = useToast();
  const form = useForm(siteSettingsSchema, initial, async (data) => {
    const res = await api.put<{ settings: SiteSettings }>('/admin/settings', data);
    qc.setQueryData(['site-settings'], res.settings);
    void qc.invalidateQueries({ queryKey: adminKeys.settings });
    toast('Ajustes guardados');
  });
  const { values, errors } = form;
  const text = (key: keyof SiteSettings) => ({
    value: values[key] ?? '',
    onChange: (e: { target: { value: string } }) => form.setValue(key, e.target.value),
  });

  return (
    <form onSubmit={form.handleSubmit} noValidate className={a.panel}>
      <h2 className={a.panelTitle}>Textos de la web</h2>
      <FormError>{form.formError}</FormError>
      <Field label="Nombre artístico" error={errors.producerName} hint="Aparece en la cabecera, el título de las páginas y los correos.">
        <Input {...text('producerName')} />
      </Field>
      <Field
        label="Descripción de la portada"
        error={errors.heroTagline}
        hint="La ven los buscadores y las redes sociales al compartir la web. Vacía: se usa una descripción de los servicios."
        optional
      >
        <Textarea rows={2} {...text('heroTagline')} />
      </Field>
      <Field
        label="Título de «Sobre nosotros»"
        error={errors.aboutTitle}
        hint="Ahora mismo no se muestra: la página usa su titular propio («Aquí no se hacen demos…»)."
        optional
      >
        <Input {...text('aboutTitle')} />
      </Field>
      <Field
        label="Texto de «Sobre nosotros»"
        error={errors.aboutBody}
        hint="Solo se muestra el primer párrafo, como entrada bajo el titular; la historia, las cifras y las reglas de la página son fijas por ahora. También se usa como descripción para buscadores."
        optional
      >
        <Textarea rows={10} {...text('aboutBody')} />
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
