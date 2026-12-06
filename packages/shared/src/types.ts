import type {
  BeatAvailability,
  BeatStatus,
  FileType,
  KeyMode,
  KeyRoot,
  MessageStatus,
  PreviewStatus,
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
}
