import type { AdminOrderDetail, AdminOrderListItem, LicenseGrantDTO, OrderDTO, OrderItemKind, OrderStatus } from '@beats/shared';
import type { AppContext } from '../../context.js';
import { bool, first, rows, type Executor } from '../../db/client.js';
import { escapeLike } from '../../lib/validation.js';
import { parseFileTypes } from '../licenses/licenses.repository.js';
import { downloadLabel, grantFiles } from '../downloads/downloads.js';

interface OrderRow {
  id: string;
  order_number: string;
  user_id: string;
  customer_name: string;
  customer_email: string;
  status: OrderStatus;
  currency: string;
  total_cents: number;
  created_at: string;
  paid_at: string | null;
  expires_at: string;
}

/**
 * Ficha enlazable de una línea: el beat o el producto, solo si sigue publicado. Las columnas `ref_*` salen de los
 * dos LEFT JOIN (beats y products) de cada consulta.
 */
const ITEM_REF_JOINS = `
  LEFT JOIN beats b ON b.id = oi.beat_id
  LEFT JOIN products pr ON pr.id = oi.product_id
  LEFT JOIN media_assets ma ON ma.id = COALESCE(b.cover_asset_id, pr.cover_asset_id)`;
const ITEM_REF_COLUMNS = 'COALESCE(b.slug, pr.slug) AS ref_slug, COALESCE(b.status, pr.status) AS ref_status, ma.storage_key AS cover_key';

async function itemsOf(ctx: AppContext, db: Executor, orderId: string) {
  const list = rows<{
    id: string; kind: OrderItemKind; beat_id: string | null; product_id: string | null; title: string; license_name: string;
    is_exclusive: number; file_types: string; unit_price_cents: number; ref_slug: string | null; ref_status: string | null;
    cover_key: string | null;
  }>(
    await db.execute({
      sql: `SELECT oi.id, oi.kind, oi.beat_id, oi.product_id, oi.title, oi.license_name, oi.is_exclusive, oi.file_types,
                   oi.unit_price_cents, ${ITEM_REF_COLUMNS}
            FROM order_items oi ${ITEM_REF_JOINS}
            WHERE oi.order_id = ? ORDER BY oi.rowid`,
      args: [orderId],
    }),
  );
  return list.map((i) => ({
    id: i.id,
    kind: i.kind,
    beatId: i.beat_id,
    productId: i.product_id,
    title: i.title,
    slug: i.ref_status === 'published' ? i.ref_slug : null,
    coverUrl: i.cover_key ? ctx.storage.publicUrl(i.cover_key) : null,
    licenseName: i.license_name,
    isExclusive: bool(i.is_exclusive),
    fileTypes: parseFileTypes(i.file_types),
    priceCents: i.unit_price_cents,
  }));
}

const toOrderDTO = async (ctx: AppContext, db: Executor, o: OrderRow): Promise<OrderDTO> => ({
  id: o.id,
  orderNumber: o.order_number,
  status: o.status,
  currency: o.currency,
  totalCents: o.total_cents,
  createdAt: o.created_at,
  paidAt: o.paid_at,
  expiresAt: o.expires_at,
  items: await itemsOf(ctx, db, o.id),
});

/** Pedido de un cliente (o de cualquiera si `userId` es null, para el panel). */
export async function loadOrderDTO(ctx: AppContext, orderId: string, userId: string | null) {
  const o = first<OrderRow>(
    await ctx.db.execute({
      sql: `SELECT * FROM orders WHERE id = ? ${userId ? 'AND user_id = ?' : ''}`,
      args: userId ? [orderId, userId] : [orderId],
    }),
  );
  return o ? toOrderDTO(ctx, ctx.db, o) : null;
}

/** Historial del cliente: pagados, reembolsados, en revisión y el pendiente en curso (no los abandonados). */
export async function listOrdersForUser(ctx: AppContext, userId: string) {
  const list = rows<OrderRow>(
    await ctx.db.execute({
      sql: `SELECT * FROM orders WHERE user_id = ?
              AND (status IN ('paid', 'refunded', 'needs_review') OR (status = 'pending' AND expires_at > ?))
            ORDER BY created_at DESC LIMIT 200`,
      args: [userId, new Date().toISOString()],
    }),
  );
  return Promise.all(list.map((o) => toOrderDTO(ctx, ctx.db, o)));
}

/** «Mis compras»: licencias de beats y productos, con lo que se puede descargar de cada una. */
export async function listGrantsForUser(ctx: AppContext, userId: string): Promise<LicenseGrantDTO[]> {
  const list = rows<{
    id: string; license_number: string; status: 'active' | 'revoked'; granted_at: string; is_exclusive: number;
    beat_id: string | null; product_id: string | null; kind: OrderItemKind; title: string; license_name: string;
    license_terms: string; file_types: string; order_number: string; ref_slug: string | null; ref_status: string | null;
    cover_key: string | null;
  }>(
    await ctx.db.execute({
      sql: `SELECT g.id, g.license_number, g.status, g.granted_at, g.is_exclusive, g.beat_id, g.product_id,
                   oi.kind, oi.title, oi.license_name, oi.license_terms, oi.file_types, o.order_number, ${ITEM_REF_COLUMNS}
            FROM license_grants g
            JOIN order_items oi ON oi.id = g.order_item_id
            JOIN orders o ON o.id = oi.order_id
            ${ITEM_REF_JOINS}
            WHERE g.user_id = ? ORDER BY g.granted_at DESC, oi.rowid`,
      args: [userId],
    }),
  );
  return Promise.all(
    list.map(async (g) => ({
      id: g.id,
      kind: g.kind,
      licenseNumber: g.license_number,
      status: g.status,
      grantedAt: g.granted_at,
      orderNumber: g.order_number,
      title: g.title,
      slug: g.ref_status === 'published' ? g.ref_slug : null,
      coverUrl: g.cover_key ? ctx.storage.publicUrl(g.cover_key) : null,
      licenseName: g.license_name,
      isExclusive: bool(g.is_exclusive),
      terms: g.kind === 'product' && g.license_terms.trim() ? g.license_terms : null,
      files:
        g.status === 'active'
          ? (await grantFiles(ctx.db, g)).map((f) => ({ fileType: f.fileType, label: downloadLabel(f.fileType), sizeBytes: f.size }))
          : [],
    })),
  );
}

export async function listOrdersAdmin(ctx: AppContext, q: { page: number; pageSize: number; q?: string; status?: OrderStatus }) {
  const where: string[] = [];
  const args: (string | number)[] = [];
  if (q.status) {
    where.push('o.status = ?');
    args.push(q.status);
  } else {
    // Por defecto no se listan los checkouts abandonados (cancelados o caducados sin pago).
    where.push("o.status NOT IN ('cancelled', 'expired')");
  }
  if (q.q) {
    where.push("(o.order_number LIKE ? ESCAPE '\\' OR o.customer_email LIKE ? ESCAPE '\\' OR o.customer_name LIKE ? ESCAPE '\\')");
    const like = `%${escapeLike(q.q)}%`;
    args.push(like, like, like);
  }
  const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = first<{ n: number }>(await ctx.db.execute({ sql: `SELECT COUNT(*) AS n FROM orders o ${w}`, args }))!.n;
  const list = rows<OrderRow & { item_count: number; has_exclusive: number }>(
    await ctx.db.execute({
      sql: `SELECT o.*, (SELECT COUNT(*) FROM order_items oi WHERE oi.order_id = o.id) AS item_count,
                   (SELECT MAX(is_exclusive) FROM order_items oi WHERE oi.order_id = o.id) AS has_exclusive
            FROM orders o ${w} ORDER BY o.created_at DESC LIMIT ? OFFSET ?`,
      args: [...args, q.pageSize, (q.page - 1) * q.pageSize],
    }),
  );
  const items: AdminOrderListItem[] = list.map((o) => ({
    id: o.id,
    orderNumber: o.order_number,
    status: o.status,
    customerName: o.customer_name,
    customerEmail: o.customer_email,
    totalCents: o.total_cents,
    currency: o.currency,
    itemCount: o.item_count,
    hasExclusive: bool(o.has_exclusive),
    createdAt: o.created_at,
    paidAt: o.paid_at,
  }));
  return { items, page: q.page, pageSize: q.pageSize, total };
}

export async function loadOrderAdmin(ctx: AppContext, id: string): Promise<AdminOrderDetail | null> {
  const o = first<OrderRow>(await ctx.db.execute({ sql: 'SELECT * FROM orders WHERE id = ?', args: [id] }));
  if (!o) return null;
  const payments = rows<{
    id: string; status: AdminOrderDetail['payments'][number]['status']; amount_cents: number; currency: string;
    provider_session_id: string | null; provider_payment_id: string | null; failure_reason: string | null; created_at: string;
  }>(await ctx.db.execute({ sql: 'SELECT * FROM payments WHERE order_id = ? ORDER BY created_at', args: [id] }));
  const grants = rows<{ id: string; order_item_id: string; license_number: string; title: string; license_name: string; status: 'active' | 'revoked'; downloads: number }>(
    await ctx.db.execute({
      sql: `SELECT g.id, g.order_item_id, g.license_number, oi.title, oi.license_name, g.status,
                   (SELECT COUNT(*) FROM downloads d WHERE d.license_grant_id = g.id) AS downloads
            FROM license_grants g JOIN order_items oi ON oi.id = g.order_item_id
            WHERE oi.order_id = ? ORDER BY oi.rowid`,
      args: [id],
    }),
  );
  const emails = rows<{ id: string; template: string; status: 'queued' | 'sent' | 'failed'; created_at: string }>(
    await ctx.db.execute({ sql: 'SELECT id, template, status, created_at FROM email_log WHERE order_id = ? ORDER BY created_at', args: [id] }),
  );
  return {
    ...(await toOrderDTO(ctx, ctx.db, o)),
    userId: o.user_id,
    customerName: o.customer_name,
    customerEmail: o.customer_email,
    payments: payments.map((p) => ({
      id: p.id,
      status: p.status,
      amountCents: p.amount_cents,
      currency: p.currency,
      providerSessionId: p.provider_session_id,
      providerPaymentId: p.provider_payment_id,
      failureReason: p.failure_reason,
      createdAt: p.created_at,
    })),
    grants: grants.map((g) => ({ id: g.id, orderItemId: g.order_item_id, licenseNumber: g.license_number, title: g.title, licenseName: g.license_name, status: g.status, downloads: g.downloads })),
    emails: emails.map((e) => ({ id: e.id, template: e.template, status: e.status, createdAt: e.created_at })),
  };
}
