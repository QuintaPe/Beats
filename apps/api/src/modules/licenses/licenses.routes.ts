import { Router } from 'express';
import { idSchema, licenseInputSchema, licenseUpdateSchema, type LicenseInput } from '@beats/shared';
import type { AppContext } from '../../context.js';
import { audit } from '../../lib/audit.js';
import { uuidv7 } from '../../lib/crypto.js';
import { conflict, notFound } from '../../lib/errors.js';
import { uniqueSlug } from '../../lib/uniqueSlug.js';
import { parse, parsePatch } from '../../lib/validation.js';
import { licensesRepository as repo, toLicenseDTO } from './licenses.repository.js';

export function createPublicLicensesRouter(ctx: AppContext) {
  const r = Router();
  r.get('/', async (_req, res) => {
    const list = await repo.list(ctx.db, { activeOnly: true });
    res.set('Cache-Control', 'no-cache').json({ items: list.map(toLicenseDTO) });
  });
  return r;
}

export function createAdminLicensesRouter(ctx: AppContext) {
  const r = Router();
  const { db } = ctx;

  r.get('/', async (_req, res) => {
    const list = await repo.list(db, { activeOnly: false });
    res.json({ items: list.map(toLicenseDTO) });
  });

  r.get('/:id', async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const l = await repo.findById(db, id);
    if (!l) throw notFound('Licencia');
    res.json({ license: toLicenseDTO(l), usage: await repo.usage(db, id) });
  });

  r.post('/', async (req, res) => {
    const input = parse(licenseInputSchema, req.body);
    const id = uuidv7();
    await db.tx(async (tx) => {
      const slug = input.slug ?? (await uniqueSlug(tx, 'licenses', input.name));
      await repo.insert(tx, id, slug, input);
      await audit(tx, { actorId: req.user?.id, action: 'license.create', entity: 'licenses', entityId: id, data: input });
    });
    res.status(201).json({ license: toLicenseDTO((await repo.findById(db, id))!) });
  });

  /**
   * Editar condiciones o precio por defecto no afecta a ventas pasadas (snapshots en order_items).
   * Lo que no se permite es cambiar la exclusividad de una licencia ya vendida: alteraría el significado del historial.
   */
  r.patch('/:id', async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const patch = parsePatch(licenseUpdateSchema, req.body);
    await db.tx(async (tx) => {
      const current = await repo.findById(tx, id);
      if (!current) throw notFound('Licencia');
      const dto = toLicenseDTO(current);
      if (patch.isExclusive !== undefined && patch.isExclusive !== dto.isExclusive) {
        const { sold } = await repo.usage(tx, id);
        if (sold > 0) {
          throw conflict('LICENSE_SOLD', 'No se puede cambiar la exclusividad de una licencia que ya se ha vendido. Crea una nueva.');
        }
      }
      const merged: LicenseInput & { slug: string } = {
        name: patch.name ?? dto.name,
        slug: patch.slug ?? dto.slug,
        description: patch.description ?? dto.description,
        terms: patch.terms ?? dto.terms,
        isExclusive: patch.isExclusive ?? dto.isExclusive,
        defaultPriceCents: patch.defaultPriceCents ?? dto.defaultPriceCents,
        fileTypes: patch.fileTypes ?? dto.fileTypes,
        maxStreams: patch.maxStreams !== undefined ? patch.maxStreams : dto.maxStreams,
        maxSales: patch.maxSales !== undefined ? patch.maxSales : dto.maxSales,
        maxMusicVideos: patch.maxMusicVideos !== undefined ? patch.maxMusicVideos : dto.maxMusicVideos,
        allowsBroadcasting: patch.allowsBroadcasting ?? dto.allowsBroadcasting,
        sortOrder: patch.sortOrder ?? dto.sortOrder,
        isActive: patch.isActive ?? dto.isActive,
      };
      await repo.update(tx, id, merged);
      await audit(tx, { actorId: req.user?.id, action: 'license.update', entity: 'licenses', entityId: id, data: patch });
    });
    res.json({ license: toLicenseDTO((await repo.findById(db, id))!) });
  });

  /** Solo se borra si nunca se ofreció ni vendió; en otro caso, desactivar (isActive=false). */
  r.delete('/:id', async (req, res) => {
    const id = parse(idSchema, req.params.id);
    await db.tx(async (tx) => {
      if (!(await repo.findById(tx, id))) throw notFound('Licencia');
      const usage = await repo.usage(tx, id);
      if (usage.offers > 0 || usage.sold > 0) {
        throw conflict('LICENSE_IN_USE', 'La licencia está en uso. Desactívala en lugar de eliminarla.', usage);
      }
      await tx.execute({ sql: 'DELETE FROM licenses WHERE id = ?', args: [id] });
      await audit(tx, { actorId: req.user?.id, action: 'license.delete', entity: 'licenses', entityId: id });
    });
    res.status(204).end();
  });

  return r;
}
