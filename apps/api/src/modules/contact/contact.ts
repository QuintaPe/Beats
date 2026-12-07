import { Router } from 'express';
import {
  adminMessagesQuerySchema,
  contactSchema,
  idSchema,
  messageStatusSchema,
  type ContactMessageDTO,
} from '@beats/shared';
import type { AppContext } from '../../context.js';
import { first, rows } from '../../db/client.js';
import { hmac, uuidv7 } from '../../lib/crypto.js';
import { notFound } from '../../lib/errors.js';
import { nowIso } from '../../lib/time.js';
import { parse } from '../../lib/validation.js';
import type { Limiters } from '../../middleware/rateLimit.js';

interface MessageRow {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  status: ContactMessageDTO['status'];
  read_at: string | null;
  created_at: string;
  service_id: string | null;
  service_title: string | null;
  reply_contact: string | null;
}

const toDTO = (m: MessageRow): ContactMessageDTO => ({
  id: m.id,
  name: m.name,
  email: m.email,
  subject: m.subject,
  message: m.message,
  status: m.status,
  readAt: m.read_at,
  createdAt: m.created_at,
  serviceId: m.service_id,
  serviceTitle: m.service_title,
  replyContact: m.reply_contact,
});

/**
 * POST /contact: guarda el mensaje, avisa al administrador (con Reply-To del remitente)
 * y envía una confirmación al remitente. Si indica un servicio, se guarda con una copia de su nombre; un id que ya
 * no existe (servicio borrado mientras se escribía) no impide enviar el mensaje: se guarda sin servicio. La IP solo se guarda como HMAC (detección de abuso sin datos personales en claro).
 */
export function createContactRouter(ctx: AppContext, limits: Limiters) {
  const r = Router();
  const { db, mailer, config, logger } = ctx;

  r.post('/', limits.contact, async (req, res) => {
    const input = parse(contactSchema, req.body);
    const accepted = { message: 'Mensaje enviado. Te hemos enviado una copia por correo.' };
    if (input.website) {
      // Honeypot relleno: se responde igual para no dar pistas al bot, pero no se guarda ni se envía nada.
      logger.warn({ ip: req.ip }, 'Mensaje de contacto descartado por honeypot');
      return void res.status(202).json(accepted);
    }
    const id = uuidv7();
    const service = input.serviceId
      ? first<{ id: string; title: string }>(
          await db.execute({ sql: 'SELECT id, title FROM services WHERE id = ?', args: [input.serviceId] }),
        )
      : undefined;
    const replyContact = input.replyContact || null;
    await db.execute({
      sql: `INSERT INTO contact_messages (id, name, email, subject, message, ip_hash, service_id, service_title, reply_contact)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        id, input.name, input.email, input.subject, input.message, hmac(config.secret, 'ip', req.ip ?? ''),
        service?.id ?? null, service?.title ?? null, replyContact,
      ],
    });
    const data = { name: input.name, email: input.email, subject: input.subject, message: input.message, service: service?.title ?? null };
    await mailer.queue('contactAdminNotification', config.mail.adminEmail, {
      ...data,
      replyContact,
      adminUrl: `${config.appUrl}/admin/mensajes/${id}`,
    }, { replyTo: input.email });
    await mailer.queue('contactConfirmation', input.email, data);
    res.status(202).json(accepted);
  });

  return r;
}

/** /admin/messages */
export function createAdminMessagesRouter(ctx: AppContext) {
  const r = Router();
  const { db } = ctx;

  r.get('/', async (req, res) => {
    const q = parse(adminMessagesQuerySchema, req.query);
    const conds: string[] = [];
    const args: string[] = [];
    if (q.status) {
      conds.push('status = ?');
      args.push(q.status);
    }
    if (q.serviceId) {
      conds.push('service_id = ?');
      args.push(q.serviceId);
    }
    const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
    const total = first<{ n: number }>(await db.execute({ sql: `SELECT COUNT(*) AS n FROM contact_messages ${where}`, args }))!.n;
    const unread = first<{ n: number }>(
      await db.execute("SELECT COUNT(*) AS n FROM contact_messages WHERE status = 'unread'"),
    )!.n;
    const items = rows<MessageRow>(
      await db.execute({
        sql: `SELECT * FROM contact_messages ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
        args: [...args, q.pageSize, (q.page - 1) * q.pageSize],
      }),
    );
    res.json({ items: items.map(toDTO), page: q.page, pageSize: q.pageSize, total, unread });
  });

  r.get('/:id', async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const m = first<MessageRow>(await db.execute({ sql: 'SELECT * FROM contact_messages WHERE id = ?', args: [id] }));
    if (!m) throw notFound('Mensaje');
    res.json({ message: toDTO(m) });
  });

  r.patch('/:id', async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const { status } = parse(messageStatusSchema, req.body);
    const now = nowIso();
    const r2 = await db.execute({
      sql: `UPDATE contact_messages SET status = ?,
              read_at = CASE WHEN ? = 'unread' THEN NULL ELSE COALESCE(read_at, ?) END
            WHERE id = ?`,
      args: [status, status, now, id],
    });
    if (!r2.rowsAffected) throw notFound('Mensaje');
    const m = first<MessageRow>(await db.execute({ sql: 'SELECT * FROM contact_messages WHERE id = ?', args: [id] }))!;
    res.json({ message: toDTO(m) });
  });

  return r;
}
