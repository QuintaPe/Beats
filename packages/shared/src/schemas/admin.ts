import { z } from 'zod';
import {
  ASSET_KINDS,
  BEAT_STATUSES,
  BPM_MAX,
  BPM_MIN,
  DEFAULT_SITE_NAME,
  FILE_TYPES,
  KEY_MODES,
  KEY_ROOTS,
  MESSAGE_STATUSES,
  UPLOAD_RULES,
  USER_ROLES,
} from '../constants.js';
import { idSchema, lineText, multilineText, paginationSchema, priceCentsSchema, slugSchema } from './common.js';

// ── Géneros y etiquetas ────────────────────────────────────────────
export const genreInputSchema = z.strictObject({
  name: lineText(1, 50, 'El nombre'),
  slug: slugSchema.optional(),
  sortOrder: z.number().int().min(0).max(10_000).default(0),
});
export type GenreInput = z.infer<typeof genreInputSchema>;

export const tagInputSchema = z.strictObject({
  name: lineText(1, 40, 'El nombre'),
  slug: slugSchema.optional(),
});
export type TagInput = z.infer<typeof tagInputSchema>;

// ── Licencias ──────────────────────────────────────────────────────
const optionalLimit = z.number().int().min(1).max(1_000_000_000).nullable().default(null);

export const licenseInputSchema = z.strictObject({
  name: lineText(2, 60, 'El nombre'),
  slug: slugSchema.optional(),
  description: multilineText(0, 500, 'La descripción').default(''),
  terms: multilineText(20, 20_000, 'Las condiciones'),
  isExclusive: z.boolean().default(false),
  defaultPriceCents: priceCentsSchema,
  fileTypes: z
    .array(z.enum(FILE_TYPES))
    .min(1, 'Selecciona al menos un tipo de archivo')
    .transform((a) => [...new Set(a)]),
  maxStreams: optionalLimit,
  maxSales: optionalLimit,
  maxMusicVideos: optionalLimit,
  allowsBroadcasting: z.boolean().default(false),
  sortOrder: z.number().int().min(0).max(10_000).default(0),
  isActive: z.boolean().default(true),
});
export type LicenseInput = z.infer<typeof licenseInputSchema>;
export const licenseUpdateSchema = licenseInputSchema.partial();
export type LicenseUpdate = z.infer<typeof licenseUpdateSchema>;

// ── Beats ──────────────────────────────────────────────────────────
const beatFields = {
  title: lineText(1, 100, 'El título'),
  slug: slugSchema.optional(),
  description: multilineText(0, 5000, 'La descripción').nullable().default(null),
  genreId: idSchema.nullable().default(null),
  bpm: z.number().int().min(BPM_MIN, `BPM mínimo ${BPM_MIN}`).max(BPM_MAX, `BPM máximo ${BPM_MAX}`),
  keyRoot: z.enum(KEY_ROOTS).nullable().default(null),
  keyMode: z.enum(KEY_MODES).nullable().default(null),
  tagIds: z
    .array(idSchema)
    .max(15, 'Máximo 15 etiquetas')
    .default([])
    .transform((a) => [...new Set(a)]),
  isFeatured: z.boolean().default(false),
};

const keyConsistency = (v: { keyRoot?: unknown; keyMode?: unknown }) =>
  (v.keyRoot == null) === (v.keyMode == null);
const keyMessage = { message: 'Indica tonalidad y modo, o ninguno', path: ['keyMode'] };

export const beatCreateSchema = z.strictObject(beatFields).refine(keyConsistency, keyMessage);
export type BeatCreateInput = z.infer<typeof beatCreateSchema>;

export const beatUpdateSchema = z
  .strictObject(beatFields)
  .partial()
  .refine((v) => !('keyRoot' in v || 'keyMode' in v) || keyConsistency(v), keyMessage);
export type BeatUpdateInput = z.infer<typeof beatUpdateSchema>;

export const beatLicensesSchema = z.strictObject({
  licenses: z
    .array(
      z.strictObject({
        licenseId: idSchema,
        priceCents: priceCentsSchema,
        isEnabled: z.boolean().default(true),
      }),
    )
    .max(20)
    .refine((a) => new Set(a.map((l) => l.licenseId)).size === a.length, 'Licencia repetida'),
});
export type BeatLicensesInput = z.infer<typeof beatLicensesSchema>;

export const assignAssetSchema = z.strictObject({ assetId: idSchema });

export const previewGenerateSchema = z
  .strictObject({
    startSeconds: z.number().int().min(0).max(3600).default(0),
    /** null = beat completo */
    durationSeconds: z.number().int().min(15).max(3600).nullable().default(null),
    tagIntervalSeconds: z.number().int().min(10).max(120).default(30),
  })
  .default({ startSeconds: 0, durationSeconds: null, tagIntervalSeconds: 30 });
export type PreviewGenerateInput = z.infer<typeof previewGenerateSchema>;

export const adminBeatsQuerySchema = paginationSchema.extend({
  q: z.string().trim().max(100).optional(),
  status: z.enum(BEAT_STATUSES).optional(),
});

// ── Subidas ────────────────────────────────────────────────────────
export const uploadRequestSchema = z
  .strictObject({
    kind: z.enum(ASSET_KINDS),
    filename: z.string().trim().min(1).max(255),
    contentType: z.string().trim().toLowerCase().max(100),
    size: z.number().int().positive(),
  })
  .superRefine((v, ctx) => {
    const rule = UPLOAD_RULES[v.kind];
    if (!rule.mimeTypes.includes(v.contentType)) {
      ctx.addIssue({ code: 'custom', path: ['contentType'], message: `Formato no permitido para ${rule.label}` });
    }
    if (v.size > rule.maxBytes) {
      ctx.addIssue({
        code: 'custom',
        path: ['size'],
        message: `${rule.label}: máximo ${Math.round(rule.maxBytes / 1024 / 1024)} MB`,
      });
    }
  });
export type UploadRequestInput = z.infer<typeof uploadRequestSchema>;

// ── Mensajes, usuarios, correos ────────────────────────────────────
export const adminMessagesQuerySchema = paginationSchema.extend({
  status: z.enum(MESSAGE_STATUSES).optional(),
  serviceId: idSchema.optional(),
});
export const messageStatusSchema = z.strictObject({ status: z.enum(MESSAGE_STATUSES) });

export const adminUsersQuerySchema = paginationSchema.extend({
  q: z.string().trim().max(100).optional(),
  role: z.enum(USER_ROLES).optional(),
});

export const adminEmailsQuerySchema = paginationSchema.extend({
  status: z.enum(['queued', 'sent', 'failed']).optional(),
});

// ── Ajustes del sitio ──────────────────────────────────────────────
const optionalUrl = z.union([z.literal(''), z.url({ protocol: /^https$/, message: 'URL https no válida' })]).default('');

export const siteSettingsSchema = z.strictObject({
  producerName: lineText(1, 80, 'El nombre del productor').default(DEFAULT_SITE_NAME),
  heroTagline: multilineText(0, 200, 'La descripción').default(''), // descripción de la portada para buscadores (Fase 10)
  aboutTitle: lineText(0, 120, 'El título').default(''),
  aboutBody: multilineText(0, 20_000, 'El texto').default(''),
  instagramUrl: optionalUrl,
  youtubeUrl: optionalUrl,
  spotifyUrl: optionalUrl,
  soundcloudUrl: optionalUrl,
  tiktokUrl: optionalUrl,
  // Páginas de servicios (formato de parseRichText en los textos largos).
  servicesOnlineIntro: multilineText(0, 2000, 'La introducción').default(''),
  servicesOnlineInfo: multilineText(0, 5000, 'La información').default(''),
  servicesStudioIntro: multilineText(0, 2000, 'La introducción').default(''),
  servicesStudioInfo: multilineText(0, 5000, 'La información').default(''),
  // Página de productos (Fase 9).
  productsIntro: multilineText(0, 2000, 'La introducción').default(''),
  productsInfo: multilineText(0, 5000, 'La información').default(''),
  productsDrumkitsText: multilineText(0, 5000, 'El texto').default(''),
  productsTemplatesText: multilineText(0, 5000, 'El texto').default(''),
  contactCtaTitle: lineText(0, 120, 'El título').default(''),
  contactCtaBody: multilineText(0, 2000, 'El texto').default(''),
});
export type SiteSettings = z.infer<typeof siteSettingsSchema>;
export const siteSettingsUpdateSchema = siteSettingsSchema.partial();
