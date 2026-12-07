import { formatKey, type KeyMode, type KeyRoot } from '@beats/shared';

const moneyFormatters = new Map<string, Intl.NumberFormat>();

export function formatMoney(cents: number, currency = 'eur'): string {
  const cur = currency.toUpperCase();
  let f = moneyFormatters.get(cur);
  if (!f) {
    f = new Intl.NumberFormat('es-ES', { style: 'currency', currency: cur });
    moneyFormatters.set(cur, f);
  }
  return f.format(cents / 100);
}

/**
 * Importe escrito por una persona → céntimos. Acepta "29,99", "29.99", "1.299", "1.299,50" y "1299".
 * Un punto seguido de grupos de exactamente 3 cifras es separador de miles (formato español). Null si no es válido.
 */
export function parseMoneyInput(input: string): number | null {
  const s = input.trim().replace(/\s|€/g, '');
  let normalized: string;
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(s)) normalized = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d+([.,]\d{1,2})?$/.test(s)) normalized = s.replace(',', '.');
  else return null;
  const value = Math.round(Number(normalized) * 100);
  return Number.isFinite(value) ? value : null;
}

/** Precio de un servicio: «50,00 € por canción», o solo el texto («Consultar») cuando no tiene precio. */
export const formatServicePrice = (s: { priceCents: number | null; priceLabel: string }) =>
  s.priceCents === null ? s.priceLabel : `${formatMoney(s.priceCents)} ${s.priceLabel}`.trim();

export const centsToInput = (cents: number) => (cents / 100).toFixed(2).replace('.', ',');

export function formatDuration(totalSeconds: number | null | undefined): string {
  if (totalSeconds == null || !Number.isFinite(totalSeconds)) return '–:––';
  const s = Math.max(0, Math.floor(totalSeconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function formatKeyLabel(root: KeyRoot | null, mode: KeyMode | null): string | null {
  return formatKey(root, mode);
}

export function formatKeyLong(root: KeyRoot | null, mode: KeyMode | null): string | null {
  if (!root) return null;
  return `${root} ${mode === 'minor' ? 'menor' : 'mayor'}`;
}

const dateFormat = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
const dateTimeFormat = new Intl.DateTimeFormat('es-ES', { dateStyle: 'medium', timeStyle: 'short' });

export const formatDate = (iso: string | null | undefined) => (iso ? dateFormat.format(new Date(iso)) : '—');
export const formatDateTime = (iso: string | null | undefined) => (iso ? dateTimeFormat.format(new Date(iso)) : '—');

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let v = bytes / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(v < 10 ? 1 : 0).replace('.', ',')} ${units[i]}`;
}

export function formatLimit(value: number | null, unit: string): string {
  return value === null ? `${unit} ilimitadas` : `${new Intl.NumberFormat('es-ES').format(value)} ${unit}`;
}
