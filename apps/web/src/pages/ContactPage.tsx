import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { contactSchema, SERVICE_CATEGORIES, SERVICE_CATEGORY_LABELS, type ContactInput } from '@beats/shared';
import type { z } from 'zod';
import { Button } from '../components/Button';
import { Alert } from '../components/Feedback';
import { Field, FormError, Input, Select, Textarea } from '../components/Form';
import { PageHeader, pageStyles } from '../components/Page';
import { useServices } from '../features/services/api';
import { useSiteName } from '../features/site/useSiteSettings';
import { api } from '../lib/api';
import { formatServicePrice } from '../lib/format';
import { contactMeta } from '../lib/routeMeta';
import { Seo } from '../lib/seo';
import { useForm } from '../lib/useForm';

const EMPTY: z.input<typeof contactSchema> = { name: '', email: '', subject: '', message: '', replyContact: '', website: '' };

/**
 * Formulario de contacto. `?servicio=<slug>` (botón «Consultar este servicio») deja el servicio elegido y propone el
 * asunto; el servicio es opcional y puede cambiarse (D-36). Un slug desconocido u oculto se ignora.
 */
export default function ContactPage() {
  const siteName = useSiteName();
  const [params] = useSearchParams();
  const services = useServices();
  const [sent, setSent] = useState<string | null>(null);
  const form = useForm(contactSchema, EMPTY, async (data: ContactInput) => {
    const res = await api.post<{ message: string }>('/contact', data);
    setSent(res.message);
    form.setValues(EMPTY);
  });
  const { values, errors, setValue } = form;

  // Preselección desde la URL, una sola vez, cuando ya se conocen los servicios.
  const slug = params.get('servicio');
  const preselected = useRef(false);
  useEffect(() => {
    if (preselected.current || !slug || !services.data) return;
    preselected.current = true;
    const s = services.data.find((x) => x.slug === slug);
    if (!s) return;
    setValue('serviceId', s.id);
    setValue('subject', `Consulta: ${s.title}`);
  }, [slug, services.data, setValue]);

  const selected = services.data?.find((s) => s.id === values.serviceId);

  return (
    <>
      <Seo {...contactMeta()} siteName={siteName} />
      <PageHeader
        eyebrow="Contacto"
        title="Hablemos"
        lead="Consulta un servicio, reserva tu sesión en el estudio o cuéntanos tu proyecto. Te respondemos lo antes posible."
      />
      <div className="container">
        <form className={pageStyles.card} style={{ display: 'grid', gap: 'var(--s-5)', maxWidth: 720 }} onSubmit={form.handleSubmit} noValidate>
          {sent && <Alert tone="success">{sent}</Alert>}
          <FormError>{form.formError}</FormError>
          <Field
            label="Servicio"
            optional
            error={errors.serviceId}
            hint={selected ? `${SERVICE_CATEGORY_LABELS[selected.category]} · ${formatServicePrice(selected)}` : 'Si no sabes cuál elegir, déjalo en blanco y cuéntanos qué necesitas.'}
          >
            <Select value={values.serviceId ?? ''} onChange={(e) => setValue('serviceId', e.target.value || undefined)}>
              <option value="">Sin especificar</option>
              {SERVICE_CATEGORIES.map((c) => {
                const group = services.data?.filter((s) => s.category === c) ?? [];
                return (
                  group.length > 0 && (
                    <optgroup key={c} label={SERVICE_CATEGORY_LABELS[c]}>
                      {group.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.subtitle ? `${s.title} (${s.subtitle})` : s.title}
                        </option>
                      ))}
                    </optgroup>
                  )
                );
              })}
            </Select>
          </Field>
          <div style={{ display: 'grid', gap: 'var(--s-5)', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
            <Field label="Nombre" error={errors.name}>
              <Input autoComplete="name" value={values.name} onChange={(e) => setValue('name', e.target.value)} />
            </Field>
            <Field label="Correo electrónico" error={errors.email}>
              <Input type="email" autoComplete="email" value={values.email} onChange={(e) => setValue('email', e.target.value)} />
            </Field>
          </div>
          <Field label="Instagram o teléfono" optional error={errors.replyContact} hint="Si prefieres que te contestemos por ahí. Siempre te escribiremos también por correo.">
            <Input autoComplete="tel" value={values.replyContact ?? ''} onChange={(e) => setValue('replyContact', e.target.value)} />
          </Field>
          <Field label="Asunto" error={errors.subject}>
            <Input value={values.subject} onChange={(e) => setValue('subject', e.target.value)} />
          </Field>
          <Field label="Mensaje" error={errors.message}>
            <Textarea rows={7} value={values.message} onChange={(e) => setValue('message', e.target.value)} />
          </Field>
          {/* Honeypot: invisible para personas, los bots lo rellenan. */}
          <div aria-hidden="true" style={{ position: 'absolute', left: '-10000px', width: 1, height: 1, overflow: 'hidden' }}>
            <label>
              Web
              <input tabIndex={-1} autoComplete="off" value={values.website ?? ''} onChange={(e) => setValue('website', e.target.value)} />
            </label>
          </div>
          <div>
            <Button type="submit" variant="primary" loading={form.submitting} icon="mail">
              Enviar mensaje
            </Button>
          </div>
        </form>
      </div>
    </>
  );
}
