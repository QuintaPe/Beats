import { useState } from 'react';
import { contactSchema } from '@beats/shared';
import { Button } from '../components/Button';
import { Alert } from '../components/Feedback';
import { Field, FormError, Input, Textarea } from '../components/Form';
import { PageHeader, pageStyles } from '../components/Page';
import { useSiteName } from '../features/site/useSiteSettings';
import { api } from '../lib/api';
import { Seo } from '../lib/seo';
import { useForm } from '../lib/useForm';

export default function ContactPage() {
  const siteName = useSiteName();
  const [sent, setSent] = useState<string | null>(null);
  const form = useForm(contactSchema, { name: '', email: '', subject: '', message: '', website: '' }, async (data) => {
    const res = await api.post<{ message: string }>('/contact', data);
    setSent(res.message);
    form.setValues({ name: '', email: '', subject: '', message: '', website: '' });
  });
  const { values, errors } = form;

  return (
    <>
      <Seo title="Contacto" siteName={siteName} path="/contacto" description="Escríbenos para beats personalizados, licencias o colaboraciones." />
      <PageHeader eyebrow="Contacto" title="Hablemos" lead="Beats a medida, dudas sobre licencias o colaboraciones. Te respondemos por correo." />
      <div className="container">
        <form className={pageStyles.card} style={{ display: 'grid', gap: 'var(--s-5)', maxWidth: 720 }} onSubmit={form.handleSubmit} noValidate>
          {sent && <Alert tone="success">{sent}</Alert>}
          <FormError>{form.formError}</FormError>
          <div style={{ display: 'grid', gap: 'var(--s-5)', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
            <Field label="Nombre" error={errors.name}>
              <Input autoComplete="name" value={values.name} onChange={(e) => form.setValue('name', e.target.value)} />
            </Field>
            <Field label="Correo electrónico" error={errors.email}>
              <Input type="email" autoComplete="email" value={values.email} onChange={(e) => form.setValue('email', e.target.value)} />
            </Field>
          </div>
          <Field label="Asunto" error={errors.subject}>
            <Input value={values.subject} onChange={(e) => form.setValue('subject', e.target.value)} />
          </Field>
          <Field label="Mensaje" error={errors.message}>
            <Textarea rows={7} value={values.message} onChange={(e) => form.setValue('message', e.target.value)} />
          </Field>
          {/* Honeypot: invisible para personas, los bots lo rellenan. */}
          <div aria-hidden="true" style={{ position: 'absolute', left: '-10000px', width: 1, height: 1, overflow: 'hidden' }}>
            <label>
              Web
              <input tabIndex={-1} autoComplete="off" value={values.website ?? ''} onChange={(e) => form.setValue('website', e.target.value)} />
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
