import { Router, type Request, type Response } from 'express';
import PDFDocument from 'pdfkit';
import { FILE_TYPE_LABELS, FILE_TYPES, idSchema, UPLOAD_RULES, type DownloadFileKind, type FileType } from '@beats/shared';
import { z } from 'zod';
import type { AppContext } from '../../context.js';
import { bool, first, type Executor } from '../../db/client.js';
import { hmac, safeEqual, uuidv7 } from '../../lib/crypto.js';
import { AppError, notFound } from '../../lib/errors.js';
import { slugify } from '../../lib/slug.js';
import { parse } from '../../lib/validation.js';
import { requireAuth } from '../../middleware/auth.js';
import type { Limiters } from '../../middleware/rateLimit.js';
import { settingsRepository } from '../settings/settings.js';

/**
 * Descargas protegidas (docs/05 §5). Los originales están en el bucket privado: solo se entregan tras comprobar la
 * licencia, se registra cada descarga y se responde con una redirección a una URL firmada de 5 minutos.
 * Dos formas de acceso: con sesión (desde la cuenta, sin caducidad) o con un enlace firmado del correo (7 días, D-12).
 * Sirve licencias de beats (archivos por tipo y contrato PDF) y productos (`file`: su archivo actual, sin PDF, D-44).
 */

/** `pdf` = contrato de licencia de un beat; `file` = archivo de un producto; el resto, archivos del beat. */
type DownloadKind = DownloadFileKind | 'pdf';
const KINDS = [...FILE_TYPES, 'file', 'pdf'] as const;

/** Nombre visible de lo que se descarga. */
export const downloadLabel = (kind: DownloadFileKind) => (kind === 'file' ? UPLOAD_RULES.document.label : FILE_TYPE_LABELS[kind]);
const SIGNED_URL_SECONDS = 300;

const EXT: Record<string, string> = { 'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/wave': 'wav', 'application/zip': 'zip', 'application/x-zip-compressed': 'zip' };

/** Token del enlace del correo: `grantId.kind.expiraUnix.firma`. La firma HMAC impide alterar cualquier parte. */
export function signDownloadToken(secret: string, grantId: string, kind: DownloadKind, expiresAt: Date) {
  const body = `${grantId}.${kind}.${Math.floor(expiresAt.getTime() / 1000)}`;
  return `${body}.${hmac(secret, 'download', body)}`;
}

function verifyDownloadToken(secret: string, token: string): { grantId: string; kind: DownloadKind } | null {
  const parts = token.split('.');
  if (parts.length !== 4) return null;
  const [grantId, kind, exp, sig] = parts as [string, string, string, string];
  if (!safeEqual(sig, hmac(secret, 'download', `${grantId}.${kind}.${exp}`))) return null;
  if (!/^\d+$/.test(exp) || Number(exp) * 1000 < Date.now()) return null;
  if (!idSchema.safeParse(grantId).success || !(KINDS as readonly string[]).includes(kind)) return null;
  return { grantId, kind: kind as DownloadKind };
}

interface GrantRow {
  id: string;
  user_id: string;
  status: string;
  license_number: string;
  is_exclusive: number;
  granted_at: string;
  kind: 'beat' | 'product';
  beat_id: string | null;
  product_id: string | null;
  title: string;
  license_name: string;
  license_terms: string;
  file_types: string;
  unit_price_cents: number;
  order_number: string;
  currency: string;
  customer_name: string;
  customer_email: string;
}

async function loadGrant(db: Executor, grantId: string) {
  return first<GrantRow>(
    await db.execute({
      sql: `SELECT g.id, g.user_id, g.status, g.license_number, g.is_exclusive, g.granted_at, g.beat_id, g.product_id,
                   oi.kind, oi.title, oi.license_name, oi.license_terms, oi.file_types, oi.unit_price_cents,
                   o.order_number, o.currency, o.customer_name, o.customer_email
            FROM license_grants g
            JOIN order_items oi ON oi.id = g.order_item_id
            JOIN orders o ON o.id = oi.order_id
            WHERE g.id = ?`,
      args: [grantId],
    }),
  );
}

interface GrantFile {
  fileType: DownloadFileKind;
  beatFileId: string | null;
  assetId: string;
  key: string;
  mime: string;
  size: number;
}

/**
 * Archivos de una compra que existen realmente. Beats: los tipos del snapshot del pedido. Productos: su archivo
 * actual (una versión corregida llega también a quien ya lo compró, ADR-0014).
 */
export async function grantFiles(db: Executor, grant: Pick<GrantRow, 'beat_id' | 'product_id' | 'file_types'>): Promise<GrantFile[]> {
  if (grant.product_id) {
    const f = first<{ id: string; storage_key: string; mime_type: string; size_bytes: number }>(
      await db.execute({
        sql: `SELECT ma.id, ma.storage_key, ma.mime_type, ma.size_bytes FROM products p
              JOIN media_assets ma ON ma.id = p.file_asset_id AND ma.status = 'ready' WHERE p.id = ?`,
        args: [grant.product_id],
      }),
    );
    return f ? [{ fileType: 'file', beatFileId: null, assetId: f.id, key: f.storage_key, mime: f.mime_type, size: f.size_bytes }] : [];
  }
  const types = grant.file_types.split(',').filter(Boolean) as FileType[];
  const files: GrantFile[] = [];
  for (const t of FILE_TYPES.filter((x) => types.includes(x))) {
    const f = first<{ id: string; asset_id: string; storage_key: string; mime_type: string; size_bytes: number }>(
      await db.execute({
        sql: `SELECT bf.id, bf.asset_id, ma.storage_key, ma.mime_type, ma.size_bytes FROM beat_files bf
              JOIN media_assets ma ON ma.id = bf.asset_id AND ma.status = 'ready'
              WHERE bf.beat_id = ? AND bf.file_type = ?`,
        args: [grant.beat_id, t],
      }),
    );
    if (f) files.push({ fileType: t, beatFileId: f.id, assetId: f.asset_id, key: f.storage_key, mime: f.mime_type, size: f.size_bytes });
  }
  return files;
}

/** Enlaces firmados para el correo de entrega: un archivo por tipo incluido y, en los beats, el contrato PDF. */
export async function deliveryLinks(ctx: AppContext, db: Executor, grantId: string) {
  const grant = (await loadGrant(db, grantId))!;
  const expires = new Date(Date.now() + ctx.config.commerce.downloadLinkDays * 86_400_000);
  const url = (kind: DownloadKind) => `${ctx.config.apiUrl}/api/v1/downloads/link/${signDownloadToken(ctx.config.secret, grantId, kind, expires)}`;
  const files = await grantFiles(db, grant);
  return [
    ...files.map((f) => ({ label: downloadLabel(f.fileType), url: url(f.fileType) })),
    ...(grant.kind === 'beat' ? [{ label: 'Contrato de licencia (PDF)', url: url('pdf') }] : []),
  ];
}

function downloadName(grant: Pick<GrantRow, 'kind' | 'title' | 'license_name'>, ext: string) {
  return grant.kind === 'product' ? `${slugify(grant.title)}.${ext}` : `${slugify(grant.title)}-${slugify(grant.license_name)}.${ext}`;
}

async function sendFile(ctx: AppContext, req: Request, res: Response, grant: GrantRow, kind: DownloadKind) {
  if (grant.status !== 'active') {
    throw new AppError(403, 'LICENSE_REVOKED', 'Esta licencia se ha revocado (reembolso o disputa del pago).');
  }
  if (kind === 'pdf') {
    if (grant.kind !== 'beat') throw notFound('Archivo'); // los productos no tienen contrato PDF (D-44)
    return sendLicensePdf(ctx, res, grant);
  }

  const file = (await grantFiles(ctx.db, grant)).find((f) => f.fileType === kind);
  if (!file) throw notFound('Archivo');
  await ctx.db.execute({
    sql: 'INSERT INTO downloads (id, license_grant_id, beat_file_id, asset_id, user_id, ip, user_agent) VALUES (?, ?, ?, ?, ?, ?, ?)',
    args: [
      uuidv7(), grant.id, file.beatFileId, file.beatFileId ? null : file.assetId, req.user?.id ?? null,
      hmac(ctx.config.secret, 'ip', req.ip ?? ''), (req.get('user-agent') ?? '').slice(0, 300),
    ],
  });
  const url = await ctx.storage.presignDownload({
    scope: 'private',
    key: file.key,
    filename: downloadName(grant, EXT[file.mime] ?? kind),
    expiresIn: SIGNED_URL_SECONDS,
  });
  res.set('Cache-Control', 'no-store').redirect(302, url);
}

/** Contrato de licencia en PDF, generado al vuelo con el snapshot del pedido (las condiciones vendidas, no las actuales). */
async function sendLicensePdf(ctx: AppContext, res: Response, g: GrantRow) {
  const settings = await settingsRepository.getPublic(ctx.db);
  const producer = settings.producerName;
  const money = new Intl.NumberFormat('es-ES', { style: 'currency', currency: g.currency.toUpperCase() }).format(g.unit_price_cents / 100);
  const date = new Intl.DateTimeFormat('es-ES', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(g.granted_at));
  const types = (g.file_types.split(',') as FileType[]).map((t) => FILE_TYPE_LABELS[t]).join(', ');

  const doc = new PDFDocument({ size: 'A4', margin: 56, info: { Title: `Licencia ${g.license_number}`, Author: producer } });
  res
    .status(200)
    .type('application/pdf')
    .set('Cache-Control', 'no-store')
    .attachment(`licencia-${g.license_number}.pdf`);
  doc.pipe(res);

  doc.font('Helvetica-Bold').fontSize(20).text('Contrato de licencia de uso');
  doc.moveDown(0.3).font('Helvetica').fontSize(10).fillColor('#555').text(`Nº ${g.license_number} · ${date}`);
  doc.moveDown(1.2).fillColor('#000');

  const row = (label: string, value: string) => {
    doc.font('Helvetica-Bold').fontSize(10).text(label, { continued: true }).font('Helvetica').text(`  ${value}`);
    doc.moveDown(0.25);
  };
  row('Licenciante:', producer);
  row('Licenciatario:', `${g.customer_name} <${g.customer_email}>`);
  row('Obra (instrumental):', g.title);
  row('Licencia:', `${g.license_name}${bool(g.is_exclusive) ? ' (EXCLUSIVA)' : ' (no exclusiva)'}`);
  row('Archivos entregados:', types);
  row('Precio pagado:', money);
  row('Pedido:', g.order_number);

  doc.moveDown(1).font('Helvetica-Bold').fontSize(12).text('Condiciones');
  doc.moveDown(0.4).font('Helvetica').fontSize(10).text(g.license_terms.replace(/^#+\s*/gm, ''), { align: 'left', lineGap: 2 });
  if (bool(g.is_exclusive)) {
    doc.moveDown(0.8).font('Helvetica-Oblique').fontSize(9).text(
      'Las licencias no exclusivas de esta obra concedidas antes de la presente siguen siendo válidas en sus propios términos.',
    );
  }
  doc.moveDown(1.5).font('Helvetica').fontSize(8).fillColor('#777').text(
    `Documento generado electrónicamente por ${producer}. Su validez puede comprobarse con el número de licencia.`,
  );
  doc.end();
}

export function createDownloadsRouter(ctx: AppContext, limits: Limiters) {
  const r = Router();
  const kindParam = z.enum(KINDS, { message: 'Tipo de archivo no válido' });

  /** Enlace del correo (sin sesión): basta el token firmado y vigente. Va antes que `/:grantId/:kind`. */
  r.get('/link/:token', limits.downloads, async (req, res) => {
    // Se abre desde el cliente de correo (navegación normal): ante un problema se lleva a la cuenta con un aviso
    // en vez de mostrar un JSON de error.
    const v = verifyDownloadToken(ctx.config.secret, String(req.params.token));
    const grant = v ? await loadGrant(ctx.db, v.grantId) : undefined;
    if (!v || !grant) return void res.redirect(302, `${ctx.config.appUrl}/cuenta?aviso=enlace-caducado`);
    if (grant.status !== 'active') return void res.redirect(302, `${ctx.config.appUrl}/cuenta?aviso=licencia-revocada`);
    await sendFile(ctx, req, res, grant, v.kind);
  });

  /** Desde la cuenta: la licencia debe pertenecer al usuario de la sesión. */
  r.get('/:grantId/:kind', limits.downloads, requireAuth, async (req, res) => {
    const grantId = parse(idSchema, req.params.grantId);
    const kind = parse(kindParam, req.params.kind);
    const grant = await loadGrant(ctx.db, grantId);
    // 404 también si es de otro usuario: no se revela que existe.
    if (!grant || grant.user_id !== req.user!.id) throw notFound('Licencia');
    await sendFile(ctx, req, res, grant, kind);
  });

  return r;
}
