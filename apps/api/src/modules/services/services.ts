import { Router } from 'express';
import {
  idSchema,
  isServicePriceValid,
  serviceInputSchema,
  serviceOrderSchema,
  servicesQuerySchema,
  serviceUpdateSchema,
  slugSchema,
  SERVICE_PRICE_LABEL_REQUIRED,
  type ServiceCategory,
  type ServiceDTO,
  type ServiceInput,
} from '@beats/shared';
import type { AppContext } from '../../context.js';
import { bool, first, rows, toInt, type Executor } from '../../db/client.js';
import { audit } from '../../lib/audit.js';
import { uuidv7 } from '../../lib/crypto.js';
import { badRequest, notFound } from '../../lib/errors.js';
import { nowIso } from '../../lib/time.js';
import { uniqueSlug } from '../../lib/uniqueSlug.js';
import { parse, parsePatch } from '../../lib/validation.js';

/**
 * Servicios online y presenciales (ver docs/14, Fase 7). No se venden en la web: se muestran con su precio
 * y se consultan por el formulario de contacto, que guarda el servicio elegido.
 */
interface ServiceRow {
  id: string;
  category: ServiceCategory;
  title: string;
  subtitle: string;
  slug: string;
  price_cents: number | null;
  price_label: string;
  summary: string;
  body: string;
  note: string;
  ideal_for: string;
  sort_order: number;
  is_featured: number;
  is_active: number;
}

const toDTO = (s: ServiceRow): ServiceDTO => ({
  id: s.id,
  category: s.category,
  title: s.title,
  subtitle: s.subtitle,
  slug: s.slug,
  priceCents: s.price_cents,
  priceLabel: s.price_label,
  summary: s.summary,
  body: s.body,
  note: s.note,
  idealFor: s.ideal_for,
  sortOrder: s.sort_order,
  isFeatured: bool(s.is_featured),
  isActive: bool(s.is_active),
});

const ORDER = 'ORDER BY CASE category WHEN \'online\' THEN 0 ELSE 1 END, sort_order, title';

export const servicesRepository = {
  async list(db: Executor, opts: { activeOnly: boolean; category?: ServiceCategory | undefined }) {
    const where: string[] = [];
    const args: string[] = [];
    if (opts.activeOnly) where.push('is_active = 1');
    if (opts.category) {
      where.push('category = ?');
      args.push(opts.category);
    }
    const sql = `SELECT * FROM services ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ${ORDER}`;
    return rows<ServiceRow>(await db.execute({ sql, args })).map(toDTO);
  },

  async findById(db: Executor, id: string) {
    const r = first<ServiceRow>(await db.execute({ sql: 'SELECT * FROM services WHERE id = ?', args: [id] }));
    return r ? toDTO(r) : undefined;
  },

  async findActiveBySlug(db: Executor, slug: string) {
    const r = first<ServiceRow>(
      await db.execute({ sql: 'SELECT * FROM services WHERE slug = ? AND is_active = 1', args: [slug] }),
    );
    return r ? toDTO(r) : undefined;
  },

  /** Siguiente posición al final de una categoría (de 10 en 10, como la carga inicial). */
  async nextSortOrder(db: Executor, category: ServiceCategory) {
    const r = first<{ n: number | null }>(
      await db.execute({ sql: 'SELECT MAX(sort_order) AS n FROM services WHERE category = ?', args: [category] }),
    );
    return (r?.n ?? 0) + 10;
  },

  async save(db: Executor, id: string, s: ServiceInput & { slug: string; sortOrder: number }, insert: boolean) {
    const values = [
      s.category, s.title, s.subtitle, s.slug, s.priceCents, s.priceLabel, s.summary, s.body, s.note, s.idealFor,
      s.sortOrder, toInt(s.isFeatured), toInt(s.isActive),
    ];
    await db.execute(
      insert
        ? {
            sql: `INSERT INTO services (category, title, subtitle, slug, price_cents, price_label, summary, body, note,
                    ideal_for, sort_order, is_featured, is_active, id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            args: [...values, id],
          }
        : {
            sql: `UPDATE services SET category = ?, title = ?, subtitle = ?, slug = ?, price_cents = ?, price_label = ?,
                    summary = ?, body = ?, note = ?, ideal_for = ?, sort_order = ?, is_featured = ?, is_active = ?,
                    updated_at = ? WHERE id = ?`,
            args: [...values, nowIso(), id],
          },
    );
  },
};

const assertPrice = (s: { priceCents: number | null; priceLabel: string }) => {
  if (!isServicePriceValid(s)) {
    throw badRequest('VALIDATION_ERROR', SERVICE_PRICE_LABEL_REQUIRED, [{ path: 'priceLabel', message: SERVICE_PRICE_LABEL_REQUIRED }]);
  }
};

/** GET /services y /services/:slug — solo servicios activos. */
export function createPublicServicesRouter(ctx: AppContext) {
  const r = Router();
  r.get('/', async (req, res) => {
    const { category } = parse(servicesQuerySchema, req.query);
    // no-cache: el navegador revalida con ETag, así un cambio del panel se ve al momento (como los ajustes).
    res.set('Cache-Control', 'no-cache').json({ items: await servicesRepository.list(ctx.db, { activeOnly: true, category }) });
  });
  r.get('/:slug', async (req, res) => {
    const service = await servicesRepository.findActiveBySlug(ctx.db, parse(slugSchema, req.params.slug));
    if (!service) throw notFound('Servicio');
    res.set('Cache-Control', 'no-cache').json({ service });
  });
  return r;
}

/** /admin/services */
export function createAdminServicesRouter(ctx: AppContext) {
  const r = Router();
  const { db } = ctx;

  r.get('/', async (_req, res) => {
    res.json({ items: await servicesRepository.list(db, { activeOnly: false }) });
  });

  /** Reordena una categoría: `ids` debe contener exactamente todos sus servicios. */
  r.put('/order', async (req, res) => {
    const { ids } = parse(serviceOrderSchema, req.body);
    await db.tx(async (tx) => {
      const found = rows<{ id: string; category: ServiceCategory }>(
        await tx.execute({ sql: `SELECT id, category FROM services WHERE id IN (${ids.map(() => '?').join(',')})`, args: ids }),
      );
      const category = found[0]?.category;
      const all = category
        ? rows<{ id: string }>(await tx.execute({ sql: 'SELECT id FROM services WHERE category = ?', args: [category] }))
        : [];
      if (found.length !== ids.length || found.some((s) => s.category !== category) || all.length !== ids.length) {
        throw badRequest('INVALID_ORDER', 'El orden debe incluir todos los servicios de una misma categoría');
      }
      for (const [i, id] of ids.entries()) {
        await tx.execute({ sql: 'UPDATE services SET sort_order = ?, updated_at = ? WHERE id = ?', args: [(i + 1) * 10, nowIso(), id] });
      }
      await audit(tx, { actorId: req.user?.id, action: 'service.reorder', entity: 'services', data: { category, ids } });
    });
    res.json({ items: await servicesRepository.list(db, { activeOnly: false }) });
  });

  r.get('/:id', async (req, res) => {
    const service = await servicesRepository.findById(db, parse(idSchema, req.params.id));
    if (!service) throw notFound('Servicio');
    res.json({ service });
  });

  r.post('/', async (req, res) => {
    const input = parse(serviceInputSchema, req.body);
    assertPrice(input);
    const id = uuidv7();
    await db.tx(async (tx) => {
      const slug = input.slug ?? (await uniqueSlug(tx, 'services', input.title));
      const sortOrder = await servicesRepository.nextSortOrder(tx, input.category);
      await servicesRepository.save(tx, id, { ...input, slug, sortOrder }, true);
      await audit(tx, { actorId: req.user?.id, action: 'service.create', entity: 'services', entityId: id, data: { title: input.title } });
    });
    res.status(201).json({ service: await servicesRepository.findById(db, id) });
  });

  /** Cambiar de categoría lo lleva al final de la nueva. Editar no afecta a los mensajes ya recibidos (copia del nombre). */
  r.patch('/:id', async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const patch = parsePatch(serviceUpdateSchema, req.body);
    await db.tx(async (tx) => {
      const current = await servicesRepository.findById(tx, id);
      if (!current) throw notFound('Servicio');
      const merged = { ...current, ...patch, slug: patch.slug ?? current.slug };
      assertPrice(merged);
      if (merged.category !== current.category) merged.sortOrder = await servicesRepository.nextSortOrder(tx, merged.category);
      await servicesRepository.save(tx, id, merged, false);
      await audit(tx, { actorId: req.user?.id, action: 'service.update', entity: 'services', entityId: id, data: Object.keys(patch) });
    });
    res.json({ service: await servicesRepository.findById(db, id) });
  });

  /** Los mensajes que lo citaban conservan el nombre copiado (`service_title`); su referencia pasa a NULL. */
  r.delete('/:id', async (req, res) => {
    const id = parse(idSchema, req.params.id);
    await db.tx(async (tx) => {
      const r2 = await tx.execute({ sql: 'DELETE FROM services WHERE id = ?', args: [id] });
      if (!r2.rowsAffected) throw notFound('Servicio');
      await audit(tx, { actorId: req.user?.id, action: 'service.delete', entity: 'services', entityId: id });
    });
    res.status(204).end();
  });

  return r;
}
