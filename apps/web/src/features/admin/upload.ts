import { UPLOAD_RULES, type AssetKind, type UploadTicket } from '@beats/shared';
import { api, ApiError } from '../../lib/api';

const EXT_MIME: Record<string, string> = {
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  zip: 'application/zip',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  avif: 'image/avif',
};

/** Algunos sistemas no informan del MIME (p. ej. ZIP en Windows): se deduce por la extensión. */
export function detectMime(file: File): string {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  return (file.type || EXT_MIME[ext] || '').toLowerCase();
}

/** Validación en cliente con las mismas reglas que el servidor (UPLOAD_RULES compartidas). */
export function validateFile(kind: AssetKind, file: File): string | null {
  const rule = UPLOAD_RULES[kind];
  if (!rule.mimeTypes.includes(detectMime(file))) return `Formato no permitido para ${rule.label}`;
  if (file.size > rule.maxBytes) return `${rule.label}: máximo ${Math.round(rule.maxBytes / 1024 / 1024)} MB`;
  return null;
}

/**
 * Reduce la portada a 1400 px como máximo y la convierte a WebP antes de subirla:
 * el catálogo carga imágenes ligeras sin necesitar procesado en el servidor.
 */
export async function optimizeCover(file: File, maxSize = 1400): Promise<File> {
  if (typeof createImageBitmap !== 'function') return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/webp', 0.86));
    if (!blob || blob.type !== 'image/webp' || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.webp', { type: 'image/webp' });
  } catch {
    return file;
  }
}

/**
 * Subida directa al almacenamiento (ADR-0005): ticket → PUT con progreso → confirmación.
 * Devuelve el id del asset listo para asignarlo.
 */
export async function uploadAsset(kind: AssetKind, file: File, onProgress?: (fraction: number) => void): Promise<string> {
  const problem = validateFile(kind, file);
  if (problem) throw new ApiError(400, 'VALIDATION_ERROR', problem);
  const contentType = detectMime(file);
  const ticket = await api.post<UploadTicket>('/admin/uploads', { kind, filename: file.name, contentType, size: file.size });

  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(ticket.method, ticket.uploadUrl);
    for (const [k, v] of Object.entries(ticket.headers)) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300
        ? resolve()
        : reject(new ApiError(xhr.status, 'UPLOAD_FAILED', 'El almacenamiento rechazó la subida. Inténtalo de nuevo.'));
    xhr.onerror = () =>
      reject(new ApiError(0, 'UPLOAD_FAILED', 'No se pudo subir el archivo (conexión o CORS del bucket).'));
    xhr.send(file);
  });

  await api.post(`/admin/uploads/${ticket.assetId}/complete`);
  onProgress?.(1);
  return ticket.assetId;
}
