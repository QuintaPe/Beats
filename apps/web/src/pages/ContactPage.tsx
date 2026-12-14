import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { contactSchema, DEFAULT_SITE_NAME, SERVICE_CATEGORIES, SERVICE_CATEGORY_LABELS, type ContactInput } from '@beats/shared';
import type { z } from 'zod';
import { Button } from '../components/Button';
import { Alert } from '../components/Feedback';
import { Field, FormError, Input, Textarea } from '../components/Form';
import { Icon } from '../components/Icon';
import { useServices } from '../features/services/api';
import { socialLinks, useSiteSettings } from '../features/site/useSiteSettings';
import { api } from '../lib/api';
import { formatServicePrice } from '../lib/format';
import { contactMeta } from '../lib/routeMeta';
import { Seo } from '../lib/seo';
import { useForm } from '../lib/useForm';
import cs from './ContactPage.module.css';

const EMPTY: z.input<typeof contactSchema> = { name: '', email: '', subject: '', message: '', replyContact: '', website: '' };

/**
 * Contacto, como página editorial (no la pantalla partida del acceso): banda con «Hablemos» a todo el ancho y, debajo,
 * a la izquierda dónde estamos, las redes y qué pasa después; a la derecha el formulario sin tarjeta, que empieza por
 * «¿Qué necesitas?» (los servicios como opciones).
 *
 * Formulario de contacto. `?servicio=<slug>` (botón «Consultar este servicio») deja el servicio elegido y propone el
 * asunto; el servicio es opcional y puede cambiarse (D-36). Un slug desconocido u oculto se ignora.
 */
export default function ContactPage() {
  const { data: settings } = useSiteSettings();
  const siteName = settings?.producerName ?? DEFAULT_SITE_NAME;
  const socials = socialLinks(settings);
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
    proposed.current = `Consulta: ${s.title}`;
  }, [slug, services.data, setValue]);

  const selected = services.data?.find((s) => s.id === values.serviceId);

  // Asunto propuesto al elegir un servicio; solo se sustituye si el visitante no lo ha cambiado.
  const proposed = useRef('');
  const pick = (id: string | undefined) => {
    setValue('serviceId', id);
    const svc = services.data?.find((x) => x.id === id);
    const next = svc ? `Consulta: ${svc.title}` : '';
    if (!values.subject || values.subject === proposed.current) {
      setValue('subject', next);
      proposed.current = next;
    }
  };

  return (
    <>
      <Seo {...contactMeta()} siteName={siteName} />
      <section className={cs.hero} aria-labelledby="contacto-titulo">
        <div className={`container ${cs.heroGrid}`}>
          <div>
            <p className={cs.kicker}>Contacto</p>
            <h1 id="contacto-titulo" className={cs.title}>
              Hablemos <span className={cs.titleHit}>de tu música</span>
            </h1>
            <p className={cs.lead}>Consulta un servicio, reserva tu sesión en el estudio o cuéntanos tu proyecto. Te respondemos lo antes posible.</p>
          </div>
          <dl className={cs.facts}>
            <div>
              <dt>Estudio</dt>
              <dd>Palma de Mallorca</dd>
            </div>
            <div>
              <dt>A distancia</dt>
              <dd>Nos envías tus archivos, estés donde estés</dd>
            </div>
            {socials.length > 0 && (
              <div>
                <dt>Redes</dt>
                <dd>
                  <ul className={cs.socials}>
                    {socials.map(([label, url]) => (
                      <li key={label}>
                        <a href={url} target="_blank" rel="noopener noreferrer">
                          {label} <Icon name="external" size={14} />
                        </a>
                      </li>
                    ))}
                  </ul>
                </dd>
              </div>
            )}
          </dl>
        </div>
      </section>

      <div className={`container ${cs.layout}`}>
        <form className={cs.form} onSubmit={form.handleSubmit} noValidate>
          {sent && <Alert tone="success">{sent}</Alert>}
          <FormError>{form.formError}</FormError>
          {/* Una sola pregunta: los servicios reales (opcional). Elegir uno propone el asunto, que sigue siendo editable. */}
          <fieldset className={cs.need}>
            <legend className={`${cs.sectionTitle} ${cs.step}`} data-step="01">
              ¿Qué necesitas?
            </legend>
            {SERVICE_CATEGORIES.map((c) => {
              const group = services.data?.filter((x) => x.category === c) ?? [];
              return (
                group.length > 0 && (
                  <div key={c} className={cs.group}>
                    <p className={cs.groupLabel}>{SERVICE_CATEGORY_LABELS[c]}</p>
                    <div className={cs.options}>
                      {group.map((x) => (
                        <label key={x.id} className={cs.option}>
                          <input type="radio" name="servicio" value={x.id} checked={values.serviceId === x.id} onChange={() => pick(x.id)} />
                          <span className={cs.optionName}>{x.title}</span>
                          <span className={cs.optionMeta}>{formatServicePrice(x)}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                )
              );
            })}
            <label className={`${cs.option} ${cs.optionOther}`}>
              <input type="radio" name="servicio" value="" checked={!values.serviceId} onChange={() => pick(undefined)} />
              <span className={cs.optionName}>Otra cosa / aún no lo sé</span>
              <span className={cs.optionMeta}>Cuéntanoslo en el mensaje y te orientamos.</span>
            </label>
            {errors.serviceId && (
              <p className={cs.needError} role="alert">
                {errors.serviceId}
              </p>
            )}
          </fieldset>
          <div className={cs.section}>
            <h2 className={`${cs.sectionTitle} ${cs.step}`} data-step="02">
              Tus datos
            </h2>
            <div className={cs.pair}>
              <Field label="Nombre" error={errors.name}>
                <Input autoComplete="name" value={values.name} onChange={(e) => setValue('name', e.target.value)} />
              </Field>
              <Field label="Correo electrónico" error={errors.email}>
                <Input type="email" autoComplete="email" value={values.email} onChange={(e) => setValue('email', e.target.value)} />
              </Field>
            </div>
            <Field
              label="Instagram o teléfono"
              optional
              error={errors.replyContact}
              hint="Si prefieres que te contestemos por ahí. Siempre te escribiremos también por correo."
            >
              <Input autoComplete="tel" value={values.replyContact ?? ''} onChange={(e) => setValue('replyContact', e.target.value)} />
            </Field>
          </div>
          <div className={cs.section}>
            <h2 className={`${cs.sectionTitle} ${cs.step}`} data-step="03">
              Tu mensaje
            </h2>
            <Field label="Asunto" error={errors.subject}>
              <Input value={values.subject} onChange={(e) => setValue('subject', e.target.value)} />
            </Field>
            <Field label="Mensaje" error={errors.message}>
              <Textarea
                rows={7}
                placeholder="Cuéntanos tu proyecto: qué tienes ya, qué buscas, referencias, plazos…"
                value={values.message}
                onChange={(e) => setValue('message', e.target.value)}
              />
            </Field>
          </div>
          {/* Honeypot: invisible para personas, los bots lo rellenan. */}
          <div aria-hidden="true" style={{ position: 'absolute', left: '-10000px', width: 1, height: 1, overflow: 'hidden' }}>
            <label>
              Web
              <input tabIndex={-1} autoComplete="off" value={values.website ?? ''} onChange={(e) => setValue('website', e.target.value)} />
            </label>
          </div>
          <Button type="submit" variant="primary" size="lg" block loading={form.submitting} icon="mail">
            Enviar mensaje
          </Button>
        </form>

        {/* Resumen de la consulta (mismo lenguaje que los datos de la banda superior): se actualiza al elegir. */}
        <aside className={cs.summary} aria-labelledby="resumen-titulo">
          <h2 id="resumen-titulo" className={cs.summaryTitle}>
            Tu consulta
          </h2>
          <dl className={cs.facts} aria-live="polite">
            <div>
              <dt>Servicio</dt>
              <dd className={selected ? undefined : cs.muted}>
                {selected ? (
                  <>
                    {selected.title}
                    <span className={cs.factSub}>{SERVICE_CATEGORY_LABELS[selected.category]}</span>
                  </>
                ) : (
                  'Sin elegir'
                )}
              </dd>
            </div>
            <div>
              <dt>Precio</dt>
              <dd className={selected ? cs.price : cs.muted}>{selected ? formatServicePrice(selected) : 'Según lo que necesites'}</dd>
            </div>
            <div>
              <dt>Respuesta</dt>
              <dd>
                Por correo
                <span className={cs.factSub}>Y por Instagram o teléfono si nos lo dejas</span>
              </dd>
            </div>
          </dl>
        </aside>
      </div>
    </>
  );
}
