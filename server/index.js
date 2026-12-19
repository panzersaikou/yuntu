import { DurableObject } from "cloudflare:workers";
import { handle, limit } from "./api.js";

// Optional operator-set daily limits use a single counter across all regions.
export class DemoBudget extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(
      "CREATE TABLE IF NOT EXISTS totals (action TEXT PRIMARY KEY, day INTEGER, used INTEGER)",
    );
  }
  reserve(action) {
    const now = Date.now();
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
