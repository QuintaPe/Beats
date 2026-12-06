import type { Executor } from '../db/client.js';
import { uuidv7 } from './crypto.js';

/** Registro de acciones sensibles del administrador (`audit_log`). */
export async function audit(
  exec: Executor,
  entry: { actorId: string | undefined; action: string; entity: string; entityId?: string | null; data?: unknown },
) {
  await exec.execute({
    sql: 'INSERT INTO audit_log (id, actor_id, action, entity, entity_id, data) VALUES (?, ?, ?, ?, ?, ?)',
    args: [
      uuidv7(),
      entry.actorId ?? null,
      entry.action,
      entry.entity,
      entry.entityId ?? null,
      entry.data === undefined ? null : JSON.stringify(entry.data),
    ],
  });
}
