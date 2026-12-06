/**
 * Crea un administrador o promueve a admin una cuenta existente (el registro público solo crea clientes).
 *   npm run create-admin -- --email admin@dominio.com --name "Nombre"
 * La contraseña se pide por terminal sin mostrarla (o se toma de ADMIN_PASSWORD para despliegues automatizados).
 */
import { parseArgs } from 'node:util';
import { createInterface } from 'node:readline';
import { emailSchema, passwordSchema } from '@beats/shared';
import { createDb, first } from '../db/client.js';
import { uuidv7 } from '../lib/crypto.js';
import { hashPassword, isCommonPassword } from '../lib/password.js';
import { nowIso } from '../lib/time.js';

function askHidden(question: string): Promise<string> {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    const write = (rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput.bind(rl);
    (rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput = (s) =>
      write(s.startsWith(question) ? s : '');
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
  });
}

const { values } = parseArgs({ options: { email: { type: 'string' }, name: { type: 'string' } } });
const email = emailSchema.safeParse(values.email);
if (!email.success || !values.name?.trim()) {
  console.error('Uso: npm run create-admin -- --email admin@dominio.com --name "Nombre"');
  process.exit(1);
}

const url = process.env.TURSO_DATABASE_URL;
if (!url) {
  console.error('Falta TURSO_DATABASE_URL');
  process.exit(1);
}
const db = createDb({ url, authToken: process.env.TURSO_AUTH_TOKEN });

try {
  const existing = first<{ id: string; role: string }>(
    await db.execute({ sql: 'SELECT id, role FROM users WHERE email = ?', args: [email.data] }),
  );
  const password = process.env.ADMIN_PASSWORD ?? (await askHidden('Contraseña: '));
  const valid = passwordSchema.safeParse(password);
  if (!valid.success || isCommonPassword(password)) {
    throw new Error(valid.success ? 'Contraseña demasiado común' : valid.error.issues[0]!.message);
  }
  if (!process.env.ADMIN_PASSWORD && (await askHidden('Repite la contraseña: ')) !== password) {
    throw new Error('Las contraseñas no coinciden');
  }
  const hash = await hashPassword(password);
  if (existing) {
    await db.batch([
      {
        sql: `UPDATE users SET role = 'admin', name = ?, password_hash = ?, updated_at = ? WHERE id = ?`,
        args: [values.name.trim(), hash, nowIso(), existing.id],
      },
      { sql: 'DELETE FROM sessions WHERE user_id = ?', args: [existing.id] },
    ]);
    console.log(`✔ ${email.data} ahora es administrador (sesiones anteriores cerradas).`);
  } else {
    await db.execute({
      sql: `INSERT INTO users (id, email, password_hash, name, role, email_verified_at) VALUES (?, ?, ?, ?, 'admin', ?)`,
      args: [uuidv7(), email.data, hash, values.name.trim(), nowIso()],
    });
    console.log(`✔ Administrador ${email.data} creado.`);
  }
} catch (err) {
  console.error(`✖ ${(err as Error).message}`);
  process.exitCode = 1;
} finally {
  db.close();
}
