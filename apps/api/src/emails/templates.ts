import { button, esc, formatMoney, h1, layout, link, muted, p, quote, table, type Brand, type RenderedEmail } from './layout.js';

/**
 * Catálogo central de plantillas. Para añadir un correo: declarar sus datos en `EmailTemplates`
 * y su función de render en `templates`. El tipado impide encolar un correo con datos incorrectos.
 */
/** Línea comprada: licencia de un beat (`licenseName` = licencia) o producto (`licenseName` = su tipo). */
interface PurchasedItem {
  title: string;
  licenseName: string;
  priceCents: number;
}

export interface EmailTemplates {
  welcome: { name: string; verifyUrl: string };
  verifyEmail: { name: string; verifyUrl: string };
  passwordReset: { name: string; resetUrl: string; expiresMinutes: number };
  passwordChanged: { name: string };
  contactConfirmation: { name: string; subject: string; message: string; service: string | null };
  contactAdminNotification: {
    name: string;
    email: string;
    subject: string;
    message: string;
    service: string | null;
    replyContact: string | null;
    adminUrl: string;
  };
  orderConfirmation: {
    name: string;
    orderNumber: string;
    items: PurchasedItem[];
    totalCents: number;
    currency: string;
    accountUrl: string;
  };
  licenseDelivery: {
    name: string;
    orderNumber: string;
    items: {
      title: string;
      licenseName: string;
      licenseNumber: string;
      files: { label: string; url: string }[];
      /** Condiciones de uso de un producto (D-44: sin contrato PDF). */
      terms: string | null;
    }[];
    linksExpireDays: number;
    accountUrl: string;
  };
  adminNewSale: {
    orderNumber: string;
    customerName: string;
    customerEmail: string;
    items: (PurchasedItem & { isExclusive: boolean })[];
    totalCents: number;
    currency: string;
    adminUrl: string;
  };
  orderRefunded: {
    name: string;
    orderNumber: string;
    items: PurchasedItem[];
    totalCents: number;
    currency: string;
    /** true cuando la compra no pudo completarse (p. ej. la exclusiva ya no estaba disponible). */
    couldNotFulfill: boolean;
    contactUrl: string;
  };
  adminOrderAlert: {
    orderNumber: string;
    kind: 'needs_review' | 'refunded' | 'disputed';
    detail: string;
    customerName: string;
    customerEmail: string;
    totalCents: number;
    currency: string;
    adminUrl: string;
  };
}

export type TemplateName = keyof EmailTemplates;

type Renderer<T> = (brand: Brand, data: T) => RenderedEmail;

const firstName = (name: string) => name.split(' ')[0] ?? name;

export const templates: { [K in TemplateName]: Renderer<EmailTemplates[K]> } = {
  welcome: (brand, d) => ({
    subject: `Bienvenido a ${brand.name}`,
    html: layout(brand, {
      preheader: 'Tu cuenta está lista. Confirma tu correo para empezar.',
      body:
        h1(`¡Hola, ${firstName(d.name)}!`) +
        p(`Tu cuenta en <strong>${esc(brand.name)}</strong> está lista. Desde ella podrás consultar tus compras y descargar tus archivos en cualquier momento.`) +
        p('Confirma tu dirección de correo para asegurarte de recibir tus archivos y licencias:') +
        button('Confirmar mi correo', d.verifyUrl) +
        muted('El enlace caduca en 48 horas.'),
    }),
    text: `Hola, ${d.name}.\n\nTu cuenta en ${brand.name} está lista.\nConfirma tu correo: ${d.verifyUrl}\n\nEl enlace caduca en 48 horas.`,
  }),

  verifyEmail: (brand, d) => ({
    subject: 'Confirma tu correo electrónico',
    html: layout(brand, {
      preheader: 'Confirma tu dirección de correo.',
      body:
        h1('Confirma tu correo') +
        p(`Hola, ${esc(firstName(d.name))}. Pulsa el botón para confirmar tu dirección de correo.`) +
        button('Confirmar mi correo', d.verifyUrl) +
        muted('El enlace caduca en 48 horas.'),
    }),
    text: `Hola, ${d.name}.\n\nConfirma tu correo: ${d.verifyUrl}\n\nEl enlace caduca en 48 horas.`,
  }),

  passwordReset: (brand, d) => ({
    subject: 'Restablece tu contraseña',
    html: layout(brand, {
      preheader: 'Has solicitado restablecer tu contraseña.',
      body:
        h1('Restablece tu contraseña') +
        p(`Hola, ${esc(firstName(d.name))}. Hemos recibido una solicitud para restablecer la contraseña de tu cuenta.`) +
        button('Elegir nueva contraseña', d.resetUrl) +
        muted(`El enlace es de un solo uso y caduca en ${d.expiresMinutes} minutos. Si no lo has solicitado tú, ignora este correo: tu contraseña no cambiará.`),
    }),
    text: `Hola, ${d.name}.\n\nRestablece tu contraseña aquí (caduca en ${d.expiresMinutes} minutos):\n${d.resetUrl}\n\nSi no lo has solicitado tú, ignora este correo.`,
  }),

  passwordChanged: (brand, d) => ({
    subject: 'Tu contraseña se ha cambiado',
    html: layout(brand, {
      preheader: 'La contraseña de tu cuenta ha cambiado.',
      body:
        h1('Contraseña actualizada') +
        p(`Hola, ${esc(firstName(d.name))}. La contraseña de tu cuenta se ha cambiado correctamente y se han cerrado las demás sesiones abiertas.`) +
        muted(`Si no has sido tú, restablece tu contraseña de inmediato desde ${link(brand.name, `${brand.appUrl}/recuperar-contrasena`)} y contacta con nosotros.`),
    }),
    text: `Hola, ${d.name}.\n\nLa contraseña de tu cuenta se ha cambiado. Si no has sido tú, restablécela en ${brand.appUrl}/recuperar-contrasena.`,
  }),

  contactConfirmation: (brand, d) => ({
    subject: `Hemos recibido tu mensaje: ${d.subject}`,
    html: layout(brand, {
      preheader: 'Gracias por escribirnos. Te responderemos lo antes posible.',
      body:
        h1('Mensaje recibido') +
        p(`Hola, ${esc(firstName(d.name))}. Gracias por escribirnos; te responderemos lo antes posible.`) +
        muted('Copia de tu mensaje:') +
        (d.service ? p(`Servicio: <strong>${esc(d.service)}</strong>`) : '') +
        p(`<strong>${esc(d.subject)}</strong>`) +
        quote(d.message),
    }),
    text: `Hola, ${d.name}.\n\nGracias por escribirnos; te responderemos lo antes posible.\n\nTu mensaje:\n${d.service ? `Servicio: ${d.service}\n` : ''}${d.subject}\n\n${d.message}`,
  }),

  contactAdminNotification: (brand, d) => ({
    subject: `[Contacto${d.service ? ` · ${d.service}` : ''}] ${d.subject}`,
    html: layout(brand, {
      preheader: `Nuevo mensaje de ${d.name}`,
      body:
        h1('Nuevo mensaje de contacto') +
        table([
          ['Nombre', esc(d.name)],
          ['Correo', link(d.email, `mailto:${d.email}`)],
          ...(d.replyContact ? [['Instagram o teléfono', esc(d.replyContact)] as [string, string]] : []),
          ...(d.service ? [['Servicio', esc(d.service)] as [string, string]] : []),
          ['Asunto', esc(d.subject)],
        ]) +
        quote(d.message) +
        button('Ver en el panel', d.adminUrl) +
        muted('Puedes responder directamente a este correo para contestar al remitente.'),
    }),
    text: `Nuevo mensaje de contacto\n\nNombre: ${d.name}\nCorreo: ${d.email}\n${d.replyContact ? `Instagram o teléfono: ${d.replyContact}\n` : ''}${d.service ? `Servicio: ${d.service}\n` : ''}Asunto: ${d.subject}\n\n${d.message}\n\nPanel: ${d.adminUrl}`,
  }),

  orderConfirmation: (brand, d) => ({
    subject: `Confirmación de tu pedido ${d.orderNumber}`,
    html: layout(brand, {
      preheader: `Pago recibido. Pedido ${d.orderNumber}.`,
      body:
        h1('¡Gracias por tu compra!') +
        p(`Hola, ${esc(firstName(d.name))}. Hemos recibido el pago de tu pedido <strong>${esc(d.orderNumber)}</strong>.`) +
        table(
          d.items.map((i) => [`${esc(i.title)}<br><span style="font-size:12px;">${esc(i.licenseName)}</span>`, formatMoney(i.priceCents, d.currency)]),
          ['Total', formatMoney(d.totalCents, d.currency)],
        ) +
        p('En un correo aparte te enviamos los enlaces de descarga y tus números de licencia. También los tienes siempre disponibles en tu cuenta.') +
        button('Ver mis compras', d.accountUrl),
    }),
    text:
      `Hola, ${d.name}.\n\nHemos recibido el pago de tu pedido ${d.orderNumber}.\n\n` +
      d.items.map((i) => `- ${i.title} (${i.licenseName}): ${formatMoney(i.priceCents, d.currency)}`).join('\n') +
      `\n\nTotal: ${formatMoney(d.totalCents, d.currency)}\n\nTus compras: ${d.accountUrl}`,
  }),

  licenseDelivery: (brand, d) => ({
    subject: `Tus descargas están listas · ${d.orderNumber}`,
    html: layout(brand, {
      preheader: 'Descarga tus archivos y guarda tus números de licencia.',
      body:
        h1('Tus archivos están listos') +
        p(`Hola, ${esc(firstName(d.name))}. Aquí tienes los archivos de tu pedido <strong>${esc(d.orderNumber)}</strong>.`) +
        d.items
          .map(
            (i) =>
              `<div style="margin:0 0 20px;padding:16px;border:1px solid #2c2a27;border-radius:8px;">` +
              p(`<strong>${esc(i.title)}</strong><br><span style="font-size:13px;color:#a39f98;">${esc(i.licenseName)} · Nº ${esc(i.licenseNumber)}</span>`) +
              i.files.map((f) => `<div style="margin:0 0 6px;font-size:14px;">${link(`Descargar ${f.label}`, f.url)}</div>`).join('') +
              (i.terms ? muted('Condiciones de uso:') + quote(i.terms) : '') +
              `</div>`,
          )
          .join('') +
        muted(`Por seguridad, estos enlaces caducan en ${d.linksExpireDays} días. Después podrás descargar tus archivos desde tu cuenta en cualquier momento.`) +
        button('Ir a mis compras', d.accountUrl),
    }),
    text:
      `Hola, ${d.name}.\n\nArchivos de tu pedido ${d.orderNumber}:\n\n` +
      d.items
        .map(
          (i) =>
            `${i.title} — ${i.licenseName} (Nº ${i.licenseNumber})\n${i.files.map((f) => `  ${f.label}: ${f.url}`).join('\n')}` +
            (i.terms ? `\n  Condiciones de uso:\n${i.terms}` : ''),
        )
        .join('\n\n') +
      `\n\nLos enlaces caducan en ${d.linksExpireDays} días. Tus compras: ${d.accountUrl}`,
  }),

  adminNewSale: (brand, d) => ({
    subject: `[Venta] ${d.orderNumber} · ${formatMoney(d.totalCents, d.currency)}${d.items.some((i) => i.isExclusive) ? ' · EXCLUSIVA' : ''}`,
    html: layout(brand, {
      preheader: `Nueva venta de ${d.customerName}`,
      body:
        h1('Nueva venta') +
        table([
          ['Pedido', esc(d.orderNumber)],
          ['Cliente', `${esc(d.customerName)}<br><span style="font-size:12px;">${esc(d.customerEmail)}</span>`],
        ]) +
        table(
          d.items.map((i) => [
            `${esc(i.title)}<br><span style="font-size:12px;">${esc(i.licenseName)}${i.isExclusive ? ' · <strong style="color:#f2a93b;">EXCLUSIVA</strong>' : ''}</span>`,
            formatMoney(i.priceCents, d.currency),
          ]),
          ['Total', formatMoney(d.totalCents, d.currency)],
        ) +
        button('Ver venta en el panel', d.adminUrl),
    }),
    text:
      `Nueva venta ${d.orderNumber}\nCliente: ${d.customerName} <${d.customerEmail}>\n\n` +
      d.items.map((i) => `- ${i.title} (${i.licenseName}${i.isExclusive ? ', EXCLUSIVA' : ''}): ${formatMoney(i.priceCents, d.currency)}`).join('\n') +
      `\n\nTotal: ${formatMoney(d.totalCents, d.currency)}\n${d.adminUrl}`,
  }),

  orderRefunded: (brand, d) => ({
    subject: d.couldNotFulfill ? `No hemos podido completar tu pedido ${d.orderNumber}` : `Reembolso del pedido ${d.orderNumber}`,
    html: layout(brand, {
      preheader: `Te hemos devuelto ${formatMoney(d.totalCents, d.currency)}.`,
      body:
        h1(d.couldNotFulfill ? 'No hemos podido completar tu compra' : 'Pedido reembolsado') +
        p(
          d.couldNotFulfill
            ? `Hola, ${esc(firstName(d.name))}. Lo sentimos: algún artículo de tu pedido <strong>${esc(d.orderNumber)}</strong> dejó de estar disponible mientras pagabas, así que no se ha completado la compra.`
            : `Hola, ${esc(firstName(d.name))}. Se ha reembolsado tu pedido <strong>${esc(d.orderNumber)}</strong>.`,
        ) +
        table(
          d.items.map((i) => [`${esc(i.title)}<br><span style="font-size:12px;">${esc(i.licenseName)}</span>`, formatMoney(i.priceCents, d.currency)]),
          ['Importe devuelto', formatMoney(d.totalCents, d.currency)],
        ) +
        p('El dinero vuelve al mismo medio de pago; según tu banco puede tardar de 5 a 10 días hábiles en aparecer.') +
        (d.couldNotFulfill ? '' : muted('Las compras de este pedido (licencias y productos) quedan anuladas y sus archivos ya no se pueden descargar.')) +
        p(`¿Dudas? ${link('Escríbenos', d.contactUrl)}.`),
    }),
    text:
      `Hola, ${d.name}.\n\n` +
      (d.couldNotFulfill
        ? `No hemos podido completar tu pedido ${d.orderNumber}: algún artículo dejó de estar disponible mientras pagabas.`
        : `Se ha reembolsado tu pedido ${d.orderNumber}. Sus compras quedan anuladas y ya no se pueden descargar.`) +
      `\n\nImporte devuelto: ${formatMoney(d.totalCents, d.currency)} (puede tardar de 5 a 10 días hábiles).\n\nContacto: ${d.contactUrl}`,
  }),

  adminOrderAlert: (brand, d) => {
    const titles = { needs_review: 'Pedido que necesita revisión', refunded: 'Pedido reembolsado', disputed: 'Disputa abierta' } as const;
    return {
      subject: `[${titles[d.kind]}] ${d.orderNumber}`,
      html: layout(brand, {
        preheader: d.detail,
        body:
          h1(titles[d.kind]) +
          p(esc(d.detail)) +
          table([
            ['Pedido', esc(d.orderNumber)],
            ['Cliente', `${esc(d.customerName)}<br><span style="font-size:12px;">${esc(d.customerEmail)}</span>`],
            ['Importe', formatMoney(d.totalCents, d.currency)],
          ]) +
          button('Ver el pedido en el panel', d.adminUrl),
      }),
      text: `${titles[d.kind]}: ${d.orderNumber}\n${d.detail}\nCliente: ${d.customerName} <${d.customerEmail}>\nImporte: ${formatMoney(d.totalCents, d.currency)}\n${d.adminUrl}`,
    };
  },
};

export function renderEmail<K extends TemplateName>(name: K, brand: Brand, data: EmailTemplates[K]): RenderedEmail {
  return templates[name](brand, data);
}