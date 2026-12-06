import type { ApiErrorBody } from '@beats/shared';

/** URL base de la API: '/api/v1' (mismo origen vía proxy en desarrollo) o la URL absoluta en producción. */
export const API_BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? '/api/v1';

export interface FieldIssue {
  path: string;
  message: string;
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
    public readonly requestId?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  /** Errores de campo (VALIDATION_ERROR y similares) indexados por ruta. */
  get fieldErrors(): Record<string, string> {
    if (!Array.isArray(this.details)) return {};
    const out: Record<string, string> = {};
    for (const d of this.details as FieldIssue[]) {
      if (d && typeof d.path === 'string' && typeof d.message === 'string' && !out[d.path]) out[d.path] = d.message;
    }
    return out;
  }

  /** Detalles en texto (p. ej. lo que falta para publicar un beat) para mostrarlos como lista. */
  get detailMessages(): string[] {
    return Array.isArray(this.details) ? this.details.filter((d): d is string => typeof d === 'string') : [];
  }
}

type Query = Record<string, string | number | boolean | null | undefined>;

export function toQueryString(params: Query): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '' || v === false) continue;
    sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
}

async function request<T>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      credentials: 'include',
      signal,
      headers: {
        Accept: 'application/json',
        // Requerido por la protección CSRF del backend en métodos que modifican estado.
        'X-Requested-With': 'fetch',
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
    throw new ApiError(0, 'NETWORK_ERROR', 'No se pudo conectar con el servidor. Revisa tu conexión.');
  }

  if (res.status === 204) return undefined as T;
  const data = (await res.json().catch(() => null)) as unknown;
  if (!res.ok) {
    const e = (data as ApiErrorBody | null)?.error;
    throw new ApiError(
      res.status,
      e?.code ?? 'HTTP_ERROR',
      e?.message ?? 'Ha ocurrido un error inesperado.',
      e?.details,
      e?.requestId,
    );
  }
  return data as T;
}

export const api = {
  get: <T>(path: string, query?: Query, signal?: AbortSignal) => request<T>('GET', path + (query ? toQueryString(query) : ''), undefined, signal),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, body ?? {}),
  put: <T>(path: string, body?: unknown) => request<T>('PUT', path, body ?? {}),
  patch: <T>(path: string, body?: unknown) => request<T>('PATCH', path, body ?? {}),
  delete: <T>(path: string) => request<T>('DELETE', path),
};

export const errorMessage = (err: unknown) =>
  err instanceof ApiError ? err.message : 'Ha ocurrido un error inesperado. Inténtalo de nuevo.';
