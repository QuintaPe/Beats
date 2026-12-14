import type {
  BeatAvailability,
  BeatStatus,
  FileType,
  KeyMode,
  KeyRoot,
  MessageStatus,
  OrderItemKind,
  OrderStatus,
  PreviewStatus,
  ProductType,
  ServiceCategory,
  UserRole,
} from './constants.js';

/** Formato único de error de la API. */
export interface ApiErrorBody {
  error: { code: string; message: string; details?: unknown; requestId?: string };
}

export interface Paginated<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
}

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  emailVerified: boolean;
  createdAt: string;
}

export interface GenreDTO {
  id: string;
  name: string;
  slug: string;
  sortOrder: number;
}

export interface TagDTO {
  id: string;
  name: string;
  slug: string;
}

export interface LicenseDTO {
  id: string;
  name: string;
  slug: string;
  description: string;
  terms: string;
  isExclusive: boolean;
  defaultPriceCents: number;
  fileTypes: FileType[];
  maxStreams: number | null;
  maxSales: number | null;
  maxMusicVideos: number | null;
  allowsBroadcasting: boolean;
  sortOrder: number;
  isActive: boolean;
}

export interface BeatListItem {
  id: string;
  slug: string;
  title: string;
  bpm: number;
  keyRoot: KeyRoot | null;
  keyMode: KeyMode | null;
  genre: Pick<GenreDTO, 'id' | 'name' | 'slug'> | null;
  tags: Pick<TagDTO, 'name' | 'slug'>[];
  coverUrl: string | null;
  previewUrl: string | null;
  durationSeconds: number | null;
  availability: BeatAvailability;
  /** Precio mínimo entre las licencias comprables; null si no hay ninguna. */
  priceFromCents: number | null;
  /**
   * Forma de onda reducida (WAVE_SUMMARY_POINTS picos entre 0 y 1, el máximo de cada tramo) para dibujarla en listas y en
   * el reproductor. Sale de los picos reales de la preview; null si aún no hay preview procesada.
   */
  wavePeaks: number[] | null;
  isFeatured: boolean;
  publishedAt: string | null;
}

export interface BeatLicenseOffer {
  licenseId: string;
  name: string;
  slug: string;
  description: string;
  terms: string;
  isExclusive: boolean;
  priceCents: number;
  fileTypes: FileType[];
  maxStreams: number | null;
  maxSales: number | null;
  maxMusicVideos: number | null;
  allowsBroadcasting: boolean;
  /** Calculado en servidor: si ahora mismo se puede comprar. */
  purchasable: boolean;
}

export interface BeatDetail extends BeatListItem {
  description: string | null;
  waveform: number[] | null;
  licenses: BeatLicenseOffer[];
  currency: string;
  /** Imagen para compartir en redes (Open Graph), generada por la API con la identidad de la marca (ADR-0016). */
  shareImageUrl: string;
}

export interface AdminBeat {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  genreId: string | null;
  bpm: number;
  keyRoot: KeyRoot | null;
  keyMode: KeyMode | null;
  tagIds: string[];
  status: BeatStatus;
  availability: BeatAvailability;
  reservedUntil: string | null;
  isFeatured: boolean;
  coverUrl: string | null;
  previewUrl: string | null;
  previewStatus: PreviewStatus;
  previewError: string | null;
  durationSeconds: number | null;
  files: { fileType: FileType; assetId: string; filename: string | null; sizeBytes: number }[];
  licenses: { licenseId: string; name: string; isExclusive: boolean; priceCents: number; isEnabled: boolean }[];
  playCount: number;
  salesCount: number;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface UploadTicket {
  assetId: string;
  uploadUrl: string;
  method: 'PUT';
  headers: Record<string, string>;
  expiresInSeconds: number;
}

export interface ContactMessageDTO {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  status: MessageStatus;
  readAt: string | null;
  createdAt: string;
  /** Servicio por el que se preguntó; `serviceTitle` es la copia del nombre en ese momento. */
  serviceId: string | null;
  serviceTitle: string | null;
  replyContact: string | null;
}

// ── Servicios ────────────────────────────────────────────────────────

export interface ServiceDTO {
  id: string;
  category: ServiceCategory;
  title: string;
  subtitle: string;
  slug: string;
  priceCents: number | null;
  priceLabel: string;
  summary: string;
  body: string;
  note: string;
  idealFor: string;
  sortOrder: number;
  isFeatured: boolean;
  isActive: boolean;
}

// ── Compra ───────────────────────────────────────────────────────────

/** Motivos por los que una línea del carrito no se puede comprar (los decide siempre el servidor). */
export type QuoteProblem = 'NOT_FOUND' | 'NOT_PUBLISHED' | 'LICENSE_UNAVAILABLE' | 'SOLD_EXCLUSIVE' | 'RESERVED' | 'ALREADY_OWNED';

/**
 * Línea del carrito validada por el servidor. Licencia de un beat (`beatId` + `licenseId`) o producto (`productId`),
 * según `kind` (ADR-0014). En los productos, `licenseName` es su tipo («Drumkit»…).
 */
export interface QuoteItem {
  kind: OrderItemKind;
  beatId: string | null;
  licenseId: string | null;
  productId: string | null;
  title: string | null;
  slug: string | null;
  coverUrl: string | null;
  licenseName: string | null;
  isExclusive: boolean;
  fileTypes: FileType[];
  priceCents: number | null;
  problem: QuoteProblem | null;
  problemMessage: string | null;
}

export interface Quote {
  items: QuoteItem[];
  totalCents: number;
  currency: string;
  /** true si todas las líneas se pueden comprar. */
  purchasable: boolean;
}

export interface CheckoutSessionResult {
  orderId: string;
  url: string;
}

export interface OrderItemDTO {
  id: string;
  kind: OrderItemKind;
  beatId: string | null;
  productId: string | null;
  title: string;
  /** Solo si el beat o el producto sigue publicado (para enlazar a su ficha). */
  slug: string | null;
  coverUrl: string | null;
  licenseName: string;
  isExclusive: boolean;
  fileTypes: FileType[];
  priceCents: number;
}

export interface OrderDTO {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  currency: string;
  totalCents: number;
  createdAt: string;
  paidAt: string | null;
  expiresAt: string;
  items: OrderItemDTO[];
}

/** Qué se descarga: un archivo del beat, o el archivo de un producto (`file`). */
export type DownloadFileKind = FileType | 'file';

/** Compra con derecho de descarga: licencia de un beat o producto digital. */
export interface LicenseGrantDTO {
  id: string;
  kind: OrderItemKind;
  licenseNumber: string;
  status: 'active' | 'revoked';
  grantedAt: string;
  orderNumber: string;
  title: string;
  slug: string | null;
  coverUrl: string | null;
  licenseName: string;
  isExclusive: boolean;
  /** Condiciones de uso de un producto, copiadas al comprarlo (los beats las llevan en el contrato PDF). */
  terms: string | null;
  /** Archivos que pueden descargarse. */
  files: { fileType: DownloadFileKind; label: string; sizeBytes: number }[];
}

export interface AdminOrderListItem {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  customerName: string;
  customerEmail: string;
  totalCents: number;
  currency: string;
  itemCount: number;
  hasExclusive: boolean;
  createdAt: string;
  paidAt: string | null;
}

export interface AdminOrderDetail extends OrderDTO {
  userId: string;
  customerName: string;
  customerEmail: string;
  payments: {
    id: string;
    status: 'created' | 'succeeded' | 'failed' | 'refunded' | 'disputed';
    amountCents: number;
    currency: string;
    providerSessionId: string | null;
    providerPaymentId: string | null;
    failureReason: string | null;
    createdAt: string;
  }[];
  grants: { id: string; orderItemId: string; licenseNumber: string; title: string; licenseName: string; status: 'active' | 'revoked'; downloads: number }[];
  emails: { id: string; template: string; status: 'queued' | 'sent' | 'failed'; createdAt: string }[];
}

/** Producto digital publicado (ficha pública). */
export interface ProductDTO {
  id: string;
  type: ProductType;
  title: string;
  slug: string;
  summary: string;
  description: string;
  contents: string;
  deliveryFormat: string;
  requirements: string;
  terms: string;
  priceCents: number;
  currency: string;
  coverUrl: string | null;
  /** Imagen para compartir en redes (Open Graph), generada por la API (ADR-0016). */
  shareImageUrl: string;
  demoUrl: string | null;
  /** Tamaño del archivo que se descarga. */
  fileSizeBytes: number | null;
  isFeatured: boolean;
  publishedAt: string | null;
}

type AssetInfo = { assetId: string; filename: string | null; sizeBytes: number } | null;

export interface AdminProduct extends Omit<ProductDTO, 'currency'> {
  status: BeatStatus;
  cover: AssetInfo;
  demo: AssetInfo;
  file: AssetInfo;
  salesCount: number;
  createdAt: string;
  updatedAt: string;
}
