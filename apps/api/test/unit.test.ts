import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseRichText, summarizePeaks } from '@beats/shared';
import { createDb } from '../src/db/client.js';
import { runMigrations } from '../src/db/migrator.js';
import { renderEmail } from '../src/emails/templates.js';
import { hmac, uuidv7 } from '../src/lib/crypto.js';
import { hashPassword, isCommonPassword, verifyPassword } from '../src/lib/password.js';
import { slugify } from '../src/lib/slug.js';
import { escapeLike } from '../src/lib/validation.js';
import { loadConfig } from '../src/config/env.js';
import { testEnv } from './helpers.js';

describe('crypto', () => {
  it('uuidv7 tiene formato v7 y es ordenable por tiempo', async () => {
    const a = uuidv7();
    await new Promise((r) => setTimeout(r, 2));
    const b = uuidv7();
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(a < b).toBe(true);
  });

  it('hmac deriva claves distintas por propósito', () => {
    expect(hmac('s', 'ip', 'x')).not.toBe(hmac('s', 'download', 'x'));
  });
});

describe('contraseñas', () => {
  it('hash y verificación con scrypt', async () => {
    const hash = await hashPassword('Clave-de-prueba-123');
    expect(hash.startsWith('scrypt$32768$8$1$')).toBe(true);
    expect(await verifyPassword('Clave-de-prueba-123', hash)).toBe(true);
    expect(await verifyPassword('otra', hash)).toBe(false);
    expect(await verifyPassword('x', 'formato-invalido')).toBe(false);
  });

  it('detecta contraseñas comunes o triviales', () => {
    expect(isCommonPassword('password123')).toBe(true);
    expect(isCommonPassword('zzzzzzzzzz')).toBe(true);
    expect(isCommonPassword('Ritmo-nocturno-88')).toBe(false);
  });
});

describe('utilidades', () => {
  it('slugify normaliza acentos y símbolos', () => {
    expect(slugify('  Noche en Málaga (Remix) & Co ')).toBe('noche-en-malaga-remix-and-co');
    expect(slugify('¡¡!!')).toBe('item');
  });

  it('escapeLike escapa comodines', () => {
    expect(escapeLike('100%_a\\b')).toBe('100\\%\\_a\\\\b');
  });
});

describe('configuración', () => {
  it('falla con un mensaje claro si falta una variable', () => {
    const env = testEnv();
    delete (env as Partial<typeof env>).APP_SECRET;
    expect(() => loadConfig(env)).toThrow(/APP_SECRET/);
  });

  it('en producción exige https y rate limit activo', () => {
    expect(() => loadConfig(testEnv({ NODE_ENV: 'production' }))).toThrow(/https/);
  });

  it('acepta varios buzones de aviso separados por comas', () => {
    const c = loadConfig(testEnv({ ADMIN_NOTIFICATION_EMAIL: ' uno@test.dev , otro@test.dev,' }));
    expect(c.mail.adminEmail).toBe('uno@test.dev, otro@test.dev');
    expect(() => loadConfig(testEnv({ ADMIN_NOTIFICATION_EMAIL: 'uno@test.dev,no-es-correo' }))).toThrow(/ADMIN_NOTIFICATION_EMAIL/);
  });
});

describe('plantillas de correo', () => {
  const brand = { name: 'Test <Beats>', appUrl: 'https://beats.test' };

  it('escapa los datos del usuario (sin inyección de HTML)', () => {
    const e = renderEmail('contactConfirmation', brand, {
      name: '<script>alert(1)</script>',
      subject: '"><img src=x onerror=alert(1)>',
      message: 'Hola <b>mundo</b>',
      service: '<i>Mezcla</i>',
    });
    expect(e.html).not.toContain('<script>');
    expect(e.html).toContain('&lt;i&gt;Mezcla&lt;/i&gt;');
    expect(e.html).not.toContain('<img src=x');
    expect(e.html).toContain('&lt;b&gt;mundo&lt;/b&gt;');
    expect(e.html).toContain('Test &lt;Beats&gt;');
  });

  it('no permite URLs javascript: en botones', () => {
    const e = renderEmail('passwordReset', brand, { name: 'A', resetUrl: 'javascript:alert(1)', expiresMinutes: 30 });
    expect(e.html).not.toContain('javascript:');
  });

  it('formatea importes en euros', () => {
    const e = renderEmail('adminNewSale', brand, {
      orderNumber: 'BT-1',
      customerName: 'Ana',
      customerEmail: 'ana@test.dev',
      items: [{ title: 'X', licenseName: 'Exclusive', priceCents: 49900, isExclusive: true }],
      totalCents: 49900,
      currency: 'eur',
      adminUrl: 'https://beats.test/admin',
    });
    expect(e.subject).toContain('EXCLUSIVA');
    expect(e.text).toMatch(/499,00\s€/);
  });
});

describe('migraciones', () => {
  it('se aplican una vez y detectan migraciones editadas', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'beats-mig-'));
    const migDir = join(dir, 'migrations');
    await import('node:fs/promises').then((fs) => fs.mkdir(migDir));
    await writeFile(join(migDir, '0001_a.sql'), 'CREATE TABLE a (id INTEGER);');
    const db = createDb({ url: `file:${join(dir, 'db.sqlite')}` });
    expect(await runMigrations(db.client, migDir)).toEqual(['0001_a']);
    expect(await runMigrations(db.client, migDir)).toEqual([]);
    await writeFile(join(migDir, '0001_a.sql'), 'CREATE TABLE a (id TEXT);');
    await expect(runMigrations(db.client, migDir)).rejects.toThrow(/ha cambiado/);
    db.close();
    await rm(dir, { recursive: true, force: true });
  });

  it('una migración fallida no deja cambios a medias', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'beats-mig-'));
    const migDir = join(dir, 'migrations');
    await import('node:fs/promises').then((fs) => fs.mkdir(migDir));
    await writeFile(join(migDir, '0001_bad.sql'), 'CREATE TABLE ok_table (id INTEGER); SELECT * FROM no_existe;');
    const db = createDb({ url: `file:${join(dir, 'db.sqlite')}` });
    await expect(runMigrations(db.client, migDir)).rejects.toThrow(/0001_bad/);
    const t = await db.execute("SELECT name FROM sqlite_master WHERE name = 'ok_table'");
    expect(t.rows).toHaveLength(0);
    db.close();
    await rm(dir, { recursive: true, force: true });
  });
});

describe('formato de texto de los servicios (parseRichText)', () => {
  it('reconoce subtítulos, listas, listas numeradas y párrafos', () => {
    const blocks = parseRichText(
      'Intro en\ndos líneas.\n\n## ¿Qué incluye?\n- Uno\n* Dos\n\n## Pasos\n1. Primero\n2) Segundo\nCierre.',
    );
    expect(blocks).toEqual([
      { type: 'paragraph', text: 'Intro en dos líneas.' },
      { type: 'heading', text: '¿Qué incluye?' },
      { type: 'list', ordered: false, items: ['Uno', 'Dos'] },
      { type: 'heading', text: 'Pasos' },
      { type: 'list', ordered: true, items: ['Primero', 'Segundo'] },
      { type: 'paragraph', text: 'Cierre.' },
    ]);
  });

  it('separa listas de distinto tipo, ignora líneas vacías y no interpreta HTML', () => {
    expect(parseRichText('- a\n1. b\n\n\n<b>x</b>\r\n')).toEqual([
      { type: 'list', ordered: false, items: ['a'] },
      { type: 'list', ordered: true, items: ['b'] },
      { type: 'paragraph', text: '<b>x</b>' },
    ]);
    expect(parseRichText('')).toEqual([]);
  });
});

describe('summarizePeaks', () => {
  it('reduce a N puntos tomando el máximo de cada tramo', () => {
    const peaks = Array.from({ length: 200 }, (_, i) => (i === 7 ? 1 : 0.1));
    const out = summarizePeaks(peaks, 20);
    expect(out).toHaveLength(20);
    expect(out[0]).toBe(1); // el golpe del índice 7 cae en el primer tramo (0–9) y no se pierde
    expect(out.slice(1).every((v) => v === 0.1)).toBe(true);
  });

  it('deja igual una lista corta (redondeada)', () => {
    expect(summarizePeaks([0.123, 0.456], 48)).toEqual([0.12, 0.46]);
  });
});
