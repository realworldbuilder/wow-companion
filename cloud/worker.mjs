// The hub on Cloudflare: D1 for the tables, KV for the files (named by their hash, so never stale), static assets for the app (wrangler.jsonc).
import { createHub } from "./hub.mjs";
const hub = env => createHub({
  db: { run: (sql, ...a) => env.DB.prepare(sql).bind(...a).run(), all: async (sql, ...a) => (await env.DB.prepare(sql).bind(...a).all()).results },
  blobs: { get: k => env.FILES.get(k, "stream"), put: (k, v) => env.FILES.put(k, v), del: k => env.FILES.delete(k) },
  assets: p => env.ASSETS.fetch(new URL(p, "https://assets.local")),
});
export default {
  fetch: (req, env) => hub(env).handle(req, { ip: req.headers.get("cf-connecting-ip") || "?" }),
  scheduled: (_, env, ctx) => ctx.waitUntil(hub(env).sweep()),
};
