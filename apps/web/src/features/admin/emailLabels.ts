/** Nombre legible de cada plantilla de correo (las de `apps/api/src/emails/templates.ts`). */
export const EMAIL_LABELS: Record<string, string> = {
  welcome: 'Bienvenida',
  verifyEmail: 'Confirmación de correo',
  passwordReset: 'Restablecer contraseña',
  passwordChanged: 'Contraseña cambiada',
  contactConfirmation: 'Consulta recibida (cliente)',
  contactAdminNotification: 'Nueva consulta (admin)',
  orderConfirmation: 'Confirmación de pedido',
  licenseDelivery: 'Entrega de licencias',
  adminNewSale: 'Aviso de venta (admin)',
  orderRefunded: 'Reembolso (cliente)',
  adminOrderAlert: 'Alerta (admin)',
};

export const emailLabel = (template: string) => EMAIL_LABELS[template] ?? template;
