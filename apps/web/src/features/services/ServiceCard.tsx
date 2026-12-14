import type { ServiceDTO } from '@beats/shared';
import { ButtonLink } from '../../components/Button';
import { Icon } from '../../components/Icon';
import { RichText } from '../../components/RichText';
import { formatMoney } from '../../lib/format';
import { contactServiceUrl } from './api';
import s from './ServiceCard.module.css';

/** Precio grande y su texto debajo; sin precio, el texto ocupa su lugar («Consultar», «Presupuesto personalizado»). */
export function ServicePrice({ service }: { service: Pick<ServiceDTO, 'priceCents' | 'priceLabel'> }) {
  return (
    <div className={s.priceBlock}>
      {service.priceCents !== null ? (
        <>
          <span className={`${s.price} mono`}>{formatMoney(service.priceCents)}</span>
          {service.priceLabel && <span className={s.priceLabel}>{service.priceLabel}</span>}
        </>
      ) : (
        <span className={s.priceText}>{service.priceLabel}</span>
      )}
    </div>
  );
}

/**
 * Tarjeta de un servicio: precio visible y botón de consulta, **sin compra** (los servicios se cobran fuera de la web).
 * - `collapsible`: el contenido completo va en un desplegable (servicios online, con textos largos).
 * - Sin `collapsible` el contenido se ve entero, para comparar paquetes en columnas (estudio).
 */
export function ServiceCard({ service, collapsible = false }: { service: ServiceDTO; collapsible?: boolean }) {
  const headingId = `servicio-${service.slug}`;
  return (
    <li className={[s.card, service.isFeatured && s.featured].filter(Boolean).join(' ')} aria-labelledby={headingId}>
      <div className={s.head}>
        <div className={s.titleRow}>
          <h3 id={headingId} className={s.title}>
            {service.title}
          </h3>
          {service.isFeatured && (
            <span className={s.flag}>
              <span className="led led-on" aria-hidden="true" />
              Recomendado
            </span>
          )}
        </div>
        {service.subtitle && <p className={s.subtitle}>{service.subtitle}</p>}
        <ServicePrice service={service} />
      </div>
      {service.summary && <p className={s.summary}>{service.summary}</p>}
      {service.body.trim() &&
        (collapsible ? (
          <details className={s.details}>
            <summary>
              Ver qué incluye <Icon name="chevronDown" size={14} />
            </summary>
            <RichText text={service.body} className={s.body} />
          </details>
        ) : (
          <RichText text={service.body} className={s.body} />
        ))}
      {service.idealFor.trim() && (
        <div className={s.ideal}>
          <span className="label">Ideal para</span>
          <RichText text={service.idealFor} />
        </div>
      )}
      {service.note.trim() && (
        <div className={s.note} role="note">
          <Icon name="alert" size={16} />
          <RichText text={service.note} />
        </div>
      )}
      <div className={s.actions}>
        <ButtonLink to={contactServiceUrl(service)} variant={service.isFeatured ? 'primary' : 'secondary'} icon="mail" block>
          Consultar este servicio
        </ButtonLink>
      </div>
    </li>
  );
}

/**
 * Servicio complementario en una fila (p. ej. «Horas adicionales»): en el estudio, los servicios sin contenido
 * detallado se muestran aparte de los paquetes, que son los que se comparan en columnas.
 */
export function ServiceExtra({ service }: { service: ServiceDTO }) {
  const headingId = `servicio-${service.slug}`;
  return (
    <div className={s.extra} role="group" aria-labelledby={headingId}>
      <div className={s.extraMain}>
        <h3 id={headingId} className={s.extraTitle}>
          {service.title}
        </h3>
        {service.summary && <p className={s.summary}>{service.summary}</p>}
        {service.note.trim() && (
          <p className={s.extraNote}>
            <Icon name="alert" size={14} /> {service.note}
          </p>
        )}
      </div>
      <ServicePrice service={service} />
      <ButtonLink to={contactServiceUrl(service)} icon="mail">
        Consultar
      </ButtonLink>
    </div>
  );
}

export const serviceGridClass = s.grid;
export const serviceGridWideClass = s.gridWide;
