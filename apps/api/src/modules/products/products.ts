import { Router } from 'express';
import {
  adminProductsQuerySchema,
  assignAssetSchema,
  idSchema,
  PRODUCT_SLOT_KIND,
  productInputSchema,
  productSlotSchema,
  productsQuerySchema,
  productUpdateSchema,
  slugSchema,
  UPLOAD_RULES,
  type AdminProduct,
  type BeatStatus,
  type ProductAssetSlot,
  type ProductDTO,
  type ProductType,
} from '@beats/shared';
import type { AppContext } from '../../context.js';
import { bool, first, rows, toInt, type Executor } from '../../db/client.js';
import { audit } from '../../lib/audit.js';
import { uuidv7 } from '../../lib/crypto.js';
import { conflict, notFound, unprocessable } from '../../lib/errors.js';
import { nowIso } from '../../lib/time.js';
import { uniqueSlug } from '../../lib/uniqueSlug.js';
import { escapeLike, parse, parsePatch } from '../../lib/validation.js';
import { deleteAssetsBestEffort, findAsset } from '../uploads/uploads.js';
import { shareImagePath } from '../seo/shareImage.js';

/**
 * Productos digitales (Fase 9, ADR-0014): drumkits, plantillas vocales… Se compran con el carrito de los beats y se
 * descargan igual. No son exclusivos ni se reservan. Un producto con pedidos no se borra: se archiva, y quien lo
 * compró lo sigue descargando (siempre el archivo actual).
 */
interface ProductRow {
  id: string;
  type: ProductType;
  title: string;
  slug: string;
  summary: string;
  description: string;
  contents: string;
  delivery_format: string;
  requirements: string;
  terms: string;
  price_cents: number;
  cover_asset_id: string | null;
  demo_asset_id: string | null;
  file_asset_id: string | null;
  status: BeatStatus;
  is_featured: number;
  sales_count: number;
  published_at: string | null;
  created_at: string;
  updated_at: string;
  cover_key: string | null;
  demo_key: string | null;
  cover_filename: string | null;
  cover_size: number | null;
  demo_filename: string | null;
  demo_size: number | null;
  file_filename: string | null;
  file_size: number | null;
}

const SELECT = `SELECT p.*,
    c.storage_key AS cover_key, c.original_filename AS cover_filename, c.size_bytes AS cover_size,
    d.storage_key AS demo_key, d.original_filename AS demo_filename, d.size_bytes AS demo_size,
    f.original_filename AS file_filename, f.size_bytes AS file_size
  FROM products p
  LEFT JOIN media_assets c ON c.id = p.cover_asset_id
  LEFT JOIN media_assets d ON d.id = p.demo_asset_id
  LEFT JOIN media_assets f ON f.id = p.file_asset_id`;

const SLOT_COLUMN: Record<ProductAssetSlot, 'cover_asset_id' | 'demo_asset_id' | 'file_asset_id'> = {
  cover: 'cover_asset_id',
  demo: 'demo_asset_id',
  file: 'file_asset_id',
};
const SLOT_LABEL: Record<ProductAssetSlot, string> = { cover: 'la portada', demo: 'la demo', file: 'el archivo del producto' };

export function createProductsRepository(ctx: Pick<AppContext, 'storage' | 'config'>) {
  const toDTO = (p: ProductRow): ProductDTO => ({
    id: p.id,
    type: p.type,
    title: p.title,
    slug: p.slug,
    summary: p.summary,
    description: p.description,
    contents: p.contents,
    deliveryFormat: p.delivery_format,
    requirements: p.requirements,
    terms: p.terms,
    priceCents: p.price_cents,
    currency: ctx.config.commerce.currency,
    coverUrl: p.cover_key ? ctx.storage.publicUrl(p.cover_key) : null,
    shareImageUrl: `${ctx.config.apiUrl}${shareImagePath('products', p.slug, p.updated_at)}`,
    demoUrl: p.demo_key ? ctx.storage.publicUrl(p.demo_key) : null,
    fileSizeBytes: p.file_size,
    isFeatured: bool(p.is_featured),
    publishedAt: p.published_at,
  });

  const asset = (id: string | null, filename: string | null, size: number | null) =>
    id ? { assetId: id, filename, sizeBytes: size ?? 0 } : null;

  const toAdmin = (p: ProductRow): AdminProduct => {
    const { currency: _c, ...dto } = toDTO(p);
    return {
      ...dto,
      status: p.status,
      cover: asset(p.cover_asset_id, p.cover_filename, p.cover_size),
      demo: asset(p.demo_asset_id, p.demo_filename, p.demo_size),
      file: asset(p.file_asset_id, p.file_filename, p.file_size),
      salesCount: p.sales_count,
      createdAt: p.created_at,
      updatedAt: p.updated_at,
    };
  };

  return {
    toDTO,
    toAdmin,
    async load(db: Executor, id: string) {
      const p = first<ProductRow>(await db.execute({ sql: `${SELECT} WHERE p.id = ?`, args: [id] }));
      if (!p) throw notFound('Producto');
      return p;
    },
    async listPublished(db: Executor, type?: ProductType) {
      const list = rows<ProductRow>(
        await db.execute({
          sql: `${SELECT} WHERE p.status = 'published' ${type ? 'AND p.type = ?' : ''}
                ORDER BY p.is_featured DESC, p.published_at DESC, p.title`,
          args: type ? [type] : [],
        }),
      );
      return list.map(toDTO);
    },
    async findPublishedBySlug(db: Executor, slug: string) {
      const p = first<ProductRow>(await db.execute({ sql: `${SELECT} WHERE p.slug = ? AND p.status = 'published'`, args: [slug] }));
      return p ? toDTO(p) : undefined;
    },
  };
}

/** Lo que falta para poder vender el producto. */
function publishProblems(p: ProductRow): string[] {
  const problems: string[] = [];
  if (!p.cover_asset_id) problems.push('Falta la portada');
  if (!p.file_asset_id) problems.push('Falta el archivo que se entrega');
  if (p.price_cents <= 0) problems.push('El precio debe ser mayor que 0');
  return problems;
}

/** GET /products y /products/:slug — solo publicados. */
export function createPublicProductsRouter(ctx: AppContext) {
  const r = Router();
  const repo = createProductsRepository(ctx);
  r.get('/', async (req, res) => {
    const { type } = parse(productsQuerySchema, req.query);
    res.set('Cache-Control', 'no-cache').json({ items: await repo.listPublished(ctx.db, type) });
  });
  r.get('/:slug', async (req, res) => {
    const product = await repo.findPublishedBySlug(ctx.db, parse(slugSchema, req.params.slug));
    if (!product) throw notFound('Producto');
    res.set('Cache-Control', 'no-cache').json({ product });
  });
  return r;
}

/** /admin/products */
export function createAdminProductsRouter(ctx: AppContext) {
  const r = Router();
  const { db } = ctx;
  const repo = createProductsRepository(ctx);
  const id = (raw: unknown) => parse(idSchema, raw);
  const respond = async (productId: string) => {
    const p = await repo.load(db, productId);
    return { product: repo.toAdmin(p), publishProblems: publishProblems(p) };
  };

  r.get('/', async (req, res) => {
    const q = parse(adminProductsQuerySchema, req.query);
    const where: string[] = [];
    const args: (string | number)[] = [];
    if (q.status) {
      where.push('p.status = ?');
      args.push(q.status);
    }
    if (q.q) {
      where.push("p.title LIKE ? ESCAPE '\\'");
      args.push(`%${escapeLike(q.q)}%`);
    }
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const total = first<{ n: number }>(await db.execute({ sql: `SELECT COUNT(*) AS n FROM products p ${w}`, args }))!.n;
    const list = rows<ProductRow>(
      await db.execute({ sql: `${SELECT} ${w} ORDER BY p.created_at DESC LIMIT ? OFFSET ?`, args: [...args, q.pageSize, (q.page - 1) * q.pageSize] }),
    );
    res.json({ items: list.map(repo.toAdmin), page: q.page, pageSize: q.pageSize, total });
  });

  r.post('/', async (req, res) => {
    const input = parse(productInputSchema, req.body);
    const productId = uuidv7();
    await db.tx(async (tx) => {
      const slug = input.slug ?? (await uniqueSlug(tx, 'products', input.title));
      await tx.execute({
        sql: `INSERT INTO products (id, type, title, slug, summary, description, contents, delivery_format, requirements, terms,
                                    price_cents, is_featured)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [productId, input.type, input.title, slug, input.summary, input.description, input.contents, input.deliveryFormat,
          input.requirements, input.terms, input.priceCents, toInt(input.isFeatured)],
      });
      await audit(tx, { actorId: req.user?.id, action: 'product.create', entity: 'products', entityId: productId, data: { title: input.title } });
    });
    res.status(201).json(await respond(productId));
  });

  r.get('/:id', async (req, res) => {
    res.json(await respond(id(req.params.id)));
  });

  r.patch('/:id', async (req, res) => {
    const productId = id(req.params.id);
    const patch = parsePatch(productUpdateSchema, req.body);
    await db.tx(async (tx) => {
      const p = await repo.load(tx, productId);
      const v = {
        type: patch.type ?? p.type,
        title: patch.title ?? p.title,
        slug: patch.slug ?? p.slug,
        summary: patch.summary ?? p.summary,
        description: patch.description ?? p.description,
        contents: patch.contents ?? p.contents,
        deliveryFormat: patch.deliveryFormat ?? p.delivery_format,
        requirements: patch.requirements ?? p.requirements,
        terms: patch.terms ?? p.terms,
        priceCents: patch.priceCents ?? p.price_cents,
        isFeatured: patch.isFeatured ?? bool(p.is_featured),
      };
      if (p.status === 'published' && v.priceCents <= 0) {
        throw conflict('BREAKS_PUBLISHED', 'El cambio dejaría el producto publicado en un estado no válido', ['El precio debe ser mayor que 0']);
      }
      await tx.execute({
        sql: `UPDATE products SET type = ?, title = ?, slug = ?, summary = ?, description = ?, contents = ?, delivery_format = ?,
                requirements = ?, terms = ?, price_cents = ?, is_featured = ?, updated_at = ? WHERE id = ?`,
        args: [v.type, v.title, v.slug, v.summary, v.description, v.contents, v.deliveryFormat, v.requirements, v.terms,
          v.priceCents, toInt(v.isFeatured), nowIso(), productId],
      });
      await audit(tx, { actorId: req.user?.id, action: 'product.update', entity: 'products', entityId: productId, data: Object.keys(patch) });
    });
    res.json(await respond(productId));
  });

  /** Asigna (o sustituye) la portada, la demo o el archivo entregable. El anterior se borra del almacenamiento. */
  r.put('/:id/assets/:slot', async (req, res) => {
    const productId = id(req.params.id);
    const slot = parse(productSlotSchema, req.params.slot);
    const { assetId } = parse(assignAssetSchema, req.body);
    const column = SLOT_COLUMN[slot];
    const previous = await db.tx(async (tx) => {
      const p = await repo.load(tx, productId);
      const a = await findAsset(tx, assetId);
      const kind = PRODUCT_SLOT_KIND[slot];
      if (!a || a.status !== 'ready' || a.kind !== kind || !UPLOAD_RULES[kind].mimeTypes.includes(a.mime_type)) {
        throw unprocessable('INVALID_ASSET', `El archivo no sirve como ${SLOT_LABEL[slot]}`);
      }
      const inUse = first(
        await tx.execute({
          sql: 'SELECT 1 FROM products WHERE id != ? AND (cover_asset_id = ? OR demo_asset_id = ? OR file_asset_id = ?)',
          args: [productId, assetId, assetId, assetId],
        }),
      );
      if (inUse) throw conflict('ASSET_IN_USE', 'Ese archivo ya está asignado a otro producto');
      await tx.execute({ sql: `UPDATE products SET ${column} = ?, updated_at = ? WHERE id = ?`, args: [assetId, nowIso(), productId] });
      await audit(tx, { actorId: req.user?.id, action: `product.${slot}`, entity: 'products', entityId: productId, data: { assetId } });
      return p[column];
    });
    if (previous && previous !== assetId) await deleteAssetsBestEffort(ctx, [previous]);
    res.json(await respond(productId));
  });

  /** Quitar un archivo. La portada y el archivo entregable no se pueden quitar de un producto publicado. */
  r.delete('/:id/assets/:slot', async (req, res) => {
    const productId = id(req.params.id);
    const slot = parse(productSlotSchema, req.params.slot);
    const column = SLOT_COLUMN[slot];
    const previous = await db.tx(async (tx) => {
      const p = await repo.load(tx, productId);
      if (p.status === 'published' && slot !== 'demo') {
        throw conflict('BREAKS_PUBLISHED', `No se puede quitar ${SLOT_LABEL[slot]} de un producto publicado`);
      }
      await tx.execute({ sql: `UPDATE products SET ${column} = NULL, updated_at = ? WHERE id = ?`, args: [nowIso(), productId] });
      await audit(tx, { actorId: req.user?.id, action: `product.${slot}_remove`, entity: 'products', entityId: productId });
      return p[column];
    });
    if (previous) await deleteAssetsBestEffort(ctx, [previous]);
    res.json(await respond(productId));
  });

  const setStatus = (status: BeatStatus, action: string) =>
    r.post(`/:id/${action}`, async (req, res) => {
      const productId = id(req.params.id);
      await db.tx(async (tx) => {
        const p = await repo.load(tx, productId);
        if (status === 'published') {
          if (p.status === 'published') return;
          const problems = publishProblems(p);
          if (problems.length) throw unprocessable('NOT_PUBLISHABLE', 'El producto no se puede publicar todavía', problems);
        }
        await tx.execute({
          sql: `UPDATE products SET status = ?, published_at = COALESCE(published_at, CASE WHEN ? = 'published' THEN ? END),
                  updated_at = ? WHERE id = ?`,
          args: [status, status, nowIso(), nowIso(), productId],
        });
        await audit(tx, { actorId: req.user?.id, action: `product.${action}`, entity: 'products', entityId: productId });
      });
      res.json(await respond(productId));
    });
  setStatus('published', 'publish');
  setStatus('draft', 'unpublish');
  setStatus('archived', 'archive');

  /** Borrado físico: solo si nunca ha estado en un pedido (las líneas lo referencian con RESTRICT). */
  r.delete('/:id', async (req, res) => {
    const productId = id(req.params.id);
    const assets = await db.tx(async (tx) => {
      const p = await repo.load(tx, productId);
      if (first(await tx.execute({ sql: 'SELECT 1 FROM order_items WHERE product_id = ? LIMIT 1', args: [productId] }))) {
        throw conflict('PRODUCT_HAS_ORDERS', 'Este producto aparece en pedidos: archívalo en lugar de eliminarlo.');
      }
      await tx.execute({ sql: 'DELETE FROM products WHERE id = ?', args: [productId] });
      await audit(tx, { actorId: req.user?.id, action: 'product.delete', entity: 'products', entityId: productId, data: { title: p.title } });
      return [p.cover_asset_id, p.demo_asset_id, p.file_asset_id];
    });
    await deleteAssetsBestEffort(ctx, assets);
    res.status(204).end();
  });

  return r;
}
