import { DurableObject } from "cloudflare:workers";
import { handle, limit } from "./api.js";

// One SQLite-backed object provides an atomic daily spending cap across regions.
// Persist only today's two counters. The one-minute burst window is in memory.
export class DemoBudget extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(
      "CREATE TABLE IF NOT EXISTS totals (action TEXT PRIMARY KEY, day INTEGER, used INTEGER)",
    );
    this.hits = new Map();
  }
  reserve(action, client) {
    const now = Date.now();
    const minute = Math.floor(now / 60000);
    if (this.minute !== minute) {
      this.hits.clear();
      this.minute = minute;
    }
    const key = action + "|" + client;
    const hits = this.hits.get(key) || 0;
    if (hits >= (action === "ask" ? 12 : 4)) return false;
    const cap = limit(this.env, action);
    if (!cap) return false;
    const day = Math.floor((now + 8 * 3600000) / 86400000);
    const result = this.sql.exec(
      `INSERT INTO totals(action,day,used) VALUES(?,?,1)
       ON CONFLICT(action) DO UPDATE SET
       used=CASE WHEN day=excluded.day THEN used+1 ELSE 1 END,day=excluded.day
       WHERE day<>excluded.day OR used<? RETURNING used`,
      action,
      day,
      cap,
    );
    if (result.toArray().length !== 1) return false;
    this.hits.set(key, hits + 1);
    return true;
  }
}

export default {
  async fetch(request, env) {
    if (!new URL(request.url).pathname.startsWith("/api/"))
      return env.ASSETS.fetch(request);
    try {
      return await handle(request, env);
    } catch {
      return new Response(null, {
        status: 500,
        headers: { "Cache-Control": "no-store" },
      });
    }
  },
};
