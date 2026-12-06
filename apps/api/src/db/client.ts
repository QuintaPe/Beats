import { createClient, type Client, type InStatement, type ResultSet, type Transaction } from '@libsql/client';

/** Cualquier cosa que ejecute SQL: el cliente o una transacción abierta. Los repositorios aceptan ambos. */
export interface Executor {
  execute(stmt: InStatement): Promise<ResultSet>;
}

export interface Db extends Executor {
  client: Client;
  batch(stmts: InStatement[]): Promise<ResultSet[]>;
  /** Transacción interactiva de escritura: commit si `fn` termina bien, rollback si lanza. */
  tx<T>(fn: (tx: Transaction) => Promise<T>): Promise<T>;
  close(): void;
}

export function createDb(opts: { url: string; authToken?: string | undefined }): Db {
  const client = createClient({ url: opts.url, authToken: opts.authToken, intMode: 'number' });
  return {
    client,
    execute: (stmt) => client.execute(stmt),
    batch: (stmts) => client.batch(stmts, 'write'),
    async tx(fn) {
      const tx = await client.transaction('write');
      try {
        const result = await fn(tx);
        await tx.commit();
        return result;
      } catch (err) {
        await tx.rollback().catch(() => undefined);
        throw err;
      } finally {
        tx.close();
      }
    },
    close: () => client.close(),
  };
}

/** Convierte filas de libSQL a objetos planos tipados (sin acceso por índice). */
export function rows<T>(rs: ResultSet): T[] {
  return rs.rows.map((r) => {
    const o: Record<string, unknown> = {};
    for (const col of rs.columns) o[col] = r[col];
    return o as T;
  });
}

export function first<T>(rs: ResultSet): T | undefined {
  return rows<T>(rs)[0];
}

/** Detecta violaciones de restricción UNIQUE para traducirlas a 409. */
export function isUniqueViolation(err: unknown): boolean {
  const e = err as { code?: string; extendedCode?: string; message?: string };
  return (
    e?.extendedCode === 'SQLITE_CONSTRAINT_UNIQUE' ||
    e?.extendedCode === 'SQLITE_CONSTRAINT_PRIMARYKEY' ||
    (typeof e?.message === 'string' && e.message.includes('UNIQUE constraint failed'))
  );
}

export const bool = (v: unknown) => v === 1 || v === true;
export const toInt = (b: boolean) => (b ? 1 : 0);
