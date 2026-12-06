import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/** UUID v7 (RFC 9562): ordenable por tiempo y no enumerable. */
export function uuidv7(): string {
  const bytes = randomBytes(16);
  const ts = BigInt(Date.now());
  for (let i = 0; i < 6; i++) bytes[i] = Number((ts >> BigInt(8 * (5 - i))) & 0xffn);
  bytes[6] = (bytes[6]! & 0x0f) | 0x70;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Token aleatorio seguro para cookies y enlaces (base64url). */
export const randomToken = (bytes = 32) => randomBytes(bytes).toString('base64url');

export const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

/** HMAC con una subclave derivada por propósito, para no reutilizar el mismo secreto en contextos distintos. */
export function hmac(secret: string, purpose: string, value: string): string {
  const key = createHmac('sha256', secret).update(`purpose:${purpose}`).digest();
  return createHmac('sha256', key).update(value).digest('base64url');
}

export function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}
