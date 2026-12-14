/** Valores de dominio compartidos entre API y web. Única fuente de verdad. */

export const USER_ROLES = ['admin', 'customer'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const KEY_ROOTS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;
export type KeyRoot = (typeof KEY_ROOTS)[number];
export const KEY_MODES = ['major', 'minor'] as const;
export type KeyMode = (typeof KEY_MODES)[number];

export const BPM_MIN = 40;
export const BPM_MAX = 300;

export const FILE_TYPES = ['mp3', 'wav', 'stems'] as const;
export type FileType = (typeof FILE_TYPES)[number];
export const FILE_TYPE_LABELS: Record<FileType, string> = {
  mp3: 'MP3',
  wav: 'WAV',
  stems: 'Stems (pistas separadas)',
};

export const BEAT_STATUSES = ['draft', 'published', 'archived'] as const;
export type BeatStatus = (typeof BEAT_STATUSES)[number];

export const BEAT_AVAILABILITY = ['available', 'reserved', 'sold_exclusive'] as const;
export type BeatAvailability = (typeof BEAT_AVAILABILITY)[number];

export const PREVIEW_STATUSES = ['none', 'processing', 'ready', 'failed'] as const;
export type PreviewStatus = (typeof PREVIEW_STATUSES)[number];

export const MESSAGE_STATUSES = ['unread', 'read', 'archived'] as const;
export type MessageStatus = (typeof MESSAGE_STATUSES)[number];

/** Servicios: online (a distancia) o en el estudio (presenciales). Se contratan por el formulario, sin pago en la web. */
export const SERVICE_CATEGORIES = ['online', 'studio'] as const;
export type ServiceCategory = (typeof SERVICE_CATEGORIES)[number];
export const SERVICE_CATEGORY_LABELS: Record<ServiceCategory, string> = {
  online: 'Servicios online',
  studio: 'Servicios presenciales',
};

export const ORDER_STATUSES = [
  'pending',
  'paid',
  'failed',
  'expired',
  'cancelled',
  'refunded',
  'needs_review',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const CATALOG_SORTS = ['newest', 'popular', 'price_asc', 'price_desc'] as const;
export type CatalogSort = (typeof CATALOG_SORTS)[number];

export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;

/** Tipos de archivo subibles y sus restricciones. */
/**
 * Tipos de archivo que se suben desde el panel. `preview` (demo MP3 de un producto, pública) y `document` (archivo
 * entregable de un producto, ZIP privado) reutilizan tipos que `media_assets` ya admitía (ADR-0014).
 */
export const ASSET_KINDS = ['cover', 'audio', 'stems', 'voice_tag', 'preview', 'document'] as const;
export type AssetKind = (typeof ASSET_KINDS)[number];

const MB = 1024 * 1024;
export const UPLOAD_RULES: Record<AssetKind, { mimeTypes: readonly string[]; maxBytes: number; label: string }> = {
  cover: { mimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/avif'], maxBytes: 5 * MB, label: 'Portada' },
  audio: {
    mimeTypes: ['audio/mpeg', 'audio/wav', 'audio/x-wav', 'audio/wave'],
    maxBytes: 300 * MB,
    label: 'Audio original',
  },
  stems: {
    mimeTypes: ['application/zip', 'application/x-zip-compressed'],
    maxBytes: 2048 * MB,
    label: 'Stems (ZIP)',
  },
  voice_tag: {
    mimeTypes: ['audio/mpeg', 'audio/wav', 'audio/x-wav', 'audio/wave'],
    maxBytes: 10 * MB,
    label: 'Voice tag',
  },
  preview: { mimeTypes: ['audio/mpeg'], maxBytes: 30 * MB, label: 'Demo (MP3)' },
  document: {
    mimeTypes: ['application/zip', 'application/x-zip-compressed'],
    maxBytes: 2048 * MB,
    label: 'Archivo del producto (ZIP)',
  },
};

// ── Productos digitales (Fase 9, ADR-0014) ─────────────────────────
export const PRODUCT_TYPES = ['drumkit', 'vocal_template', 'other'] as const;
export type ProductType = (typeof PRODUCT_TYPES)[number];
export const PRODUCT_TYPE_LABELS: Record<ProductType, string> = {
  drumkit: 'Drumkit',
  vocal_template: 'Plantilla vocal',
  other: 'Producto digital',
};

/** Archivos de un producto y el tipo de subida de cada uno. */
export const PRODUCT_ASSET_SLOTS = ['cover', 'demo', 'file'] as const;
export type ProductAssetSlot = (typeof PRODUCT_ASSET_SLOTS)[number];
export const PRODUCT_SLOT_KIND: Record<ProductAssetSlot, AssetKind> = { cover: 'cover', demo: 'preview', file: 'document' };

/** Tipo de línea de un pedido. */
export const ORDER_ITEM_KINDS = ['beat', 'product'] as const;
export type OrderItemKind = (typeof ORDER_ITEM_KINDS)[number];

/** Tipo de archivo de beat → tipo de asset y MIME aceptados. */
export const FILE_TYPE_MIME: Record<FileType, readonly string[]> = {
  mp3: ['audio/mpeg'],
  wav: ['audio/wav', 'audio/x-wav', 'audio/wave'],
  stems: UPLOAD_RULES.stems.mimeTypes,
};

export function formatKey(root: KeyRoot | null, mode: KeyMode | null): string | null {
  if (!root) return null;
  return mode === 'minor' ? `${root}m` : root;
}

/** Nombre de la marca mientras no se cambie en Ajustes (Fase 10, D-17). */
export const DEFAULT_SITE_NAME = 'MPR Beats';

/** Nº de picos de la forma de onda reducida que acompaña a cada beat en las listas y el reproductor. */
export const WAVE_SUMMARY_POINTS = 48;

/**
 * Reduce los picos de una forma de onda a `points` valores tomando el máximo de cada tramo (así no se pierden los
 * golpes). Si ya hay `points` o menos, los devuelve tal cual. Redondea a 2 decimales para aligerar el JSON.
 */
export function summarizePeaks(peaks: readonly number[], points: number = WAVE_SUMMARY_POINTS): number[] {
  if (peaks.length <= points) return peaks.map((p) => Math.round(p * 100) / 100);
  const out: number[] = [];
  for (let i = 0; i < points; i++) {
    const from = Math.floor((i * peaks.length) / points);
    const to = Math.max(from + 1, Math.floor(((i + 1) * peaks.length) / points));
    let max = 0;
    for (let j = from; j < to; j++) max = Math.max(max, peaks[j]!);
    out.push(Math.round(max * 100) / 100);
  }
  return out;
}
