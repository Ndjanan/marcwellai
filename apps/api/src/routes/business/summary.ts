import { Hono } from 'hono';
import { db, ok, startOfTodayWat, unwrap, unwrapCount } from './http';
import type { BusinessEnv, Row } from './types';

export const summaryRoutes = new Hono<BusinessEnv>();

/** Accueil : conversations du jour, clients à reprendre, état du bot. Données réelles uniquement (les prospects ont leur propre résumé : /leads/summary). */
summaryRoutes.get('/summary', async (c) => {
  const mid = c.var.businessId;
  const todayStart = startOfTodayWat().toISOString();
  const head = { count: 'exact', head: true } as const;
  const [conversationsToday, handoverWaiting, bots] = await Promise.all([
    db(c).from('conversations').select('id', head).eq('business_id', mid).gte('last_message_at', todayStart),
    db(c).from('conversations').select('id', head).eq('business_id', mid).eq('status', 'human_handover'),
    db(c).from('bots').select('is_enabled, status').eq('business_id', mid).maybeSingle()
  ]);
  const bot = unwrap(bots, 'summary:bot') as Row | null;
  return ok(c, {
    conversations_today: unwrapCount(conversationsToday, 'summary:conversations'),
    handover_waiting: unwrapCount(handoverWaiting, 'summary:handover'),
    bot: bot ? { is_enabled: !!bot.is_enabled, status: bot.status } : null,
    generated_at: new Date().toISOString()
  });
});
