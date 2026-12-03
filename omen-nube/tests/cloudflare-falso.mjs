// Lo mínimo de 'cloudflare:workers' para probar el Worker con Node (node:sqlite hace de base del Durable Object).
import { DatabaseSync } from 'node:sqlite';
export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }
export class WorkerEntrypoint { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }
globalThis.WebSocketRequestResponsePair ??= class { constructor(a, b) { this.a = a; this.b = b; } };

export function ctxFalso() {
  const db = new DatabaseSync(':memory:');
  const sql = {
    exec(q, ...params) {
      const partes = q.split(';').map(s => s.trim()).filter(Boolean);
      if (partes.length > 1 && !params.length) { db.exec(q); return { toArray: () => [] }; }
      const st = db.prepare(q);
      const filas = /^\s*(SELECT|WITH)/i.test(q) ? st.all(...params) : (st.run(...params), []);
      return { toArray: () => filas.map(f => ({ ...f })) };
    },
  };
  return { storage: { sql }, setWebSocketAutoResponse() {}, getWebSockets: () => [] };
}
