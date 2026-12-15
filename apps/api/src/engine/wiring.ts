/** Câblage de production : assemble les vraies dépendances en un seul endroit. */
import type { Bindings } from "../env";
import { getSupabaseAdmin } from "../auth";
import { normalizePhone } from "../lib";
import { getBotAccess } from "../bot/access";
import { createMessenger } from "../whatsapp";
import { makeNormalizer } from "../whatsapp/phone";
import type { EngineDeps } from "./deps";
import { createKvRateLimiter } from "./ratelimit";
import { createSupabaseEngineStore } from "./store.supabase";

export function defaultDeps(env: Bindings): EngineDeps {
  const db = getSupabaseAdmin(env);
  const normalize = makeNormalizer(normalizePhone as (raw: string) => string);
  return {
    store: createSupabaseEngineStore(db, (env.SITE_URL || "").replace(/\/+$/, ""), env.CACHE),
    messenger: createMessenger(env),
    getBotAccess: (botId) => getBotAccess(env, botId),
    rateLimiter: createKvRateLimiter(env.CACHE),
    normalizePhone: normalize,
    now: () => new Date(),
    log: (level, msg, extra) => console[level](JSON.stringify({ scope: "engine", msg, ...extra }))
  };
}
