import { Hono } from 'hono';
import { requireAuth, requireBusiness } from '../../auth/index';
import type { MiddlewareHandler } from 'hono';
import type { BusinessRole } from '../../db/businesses';
import { conversationRoutes } from './conversations';
import { faqRoutes } from './faq';
import { handleError } from './http';
import { contentRoutes } from './content';
import { leadRoutes } from './leads';
import { accountRoutes, settingsRoutes } from './settings';
import { summaryRoutes } from './summary';
import type { BusinessEnv } from './types';

/**
 * Monté sur /api/business par l'intégrateur.
 *  - /me : requireAuth seulement
 *  - tout le reste   : requireBusiness — le business_id vient du JWT (c.var.businessId), jamais de l'URL ni du corps
 */
export const businessRoutes = new Hono<BusinessEnv>();
businessRoutes.onError(handleError);

const account = new Hono<BusinessEnv>();
account.use('/me', requireAuth);
account.route('/', accountRoutes);

/**
 * Droits par rôle sur les ACTIONS (les lectures restent ouvertes aux 4 rôles ; la RLS borne en plus l'accès direct) :
 *   owner/admin           : réglages du bot, WhatsApp, effacement d'un contact
 *   owner/admin/manager   : FAQ, prospects, contenu du site (site-settings, content, site/publish)
 *   support               : lecture + conversations (répondre, reprendre la main)
 */
const MGMT: BusinessRole[] = ['owner', 'admin', 'manager'];
const STAFF: BusinessRole[] = ['owner', 'admin'];
const ALL: BusinessRole[] = ['owner', 'admin', 'manager', 'support'];
export function rolesAllowedFor(method: string, path: string): BusinessRole[] {
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return ALL;
  const p = path.replace(/^\/+/, '/');
  if (/^\/(settings|bot|whatsapp)(\/|$)/.test(p) || /^\/contacts\/[^/]+\/erase$/.test(p)) return STAFF;
  if (/^\/conversations(\/|$)/.test(p)) return ALL;
  return MGMT; // faqs, leads
}
const roleGuard: MiddlewareHandler<BusinessEnv> = async (c, next) => {
  const allowed = rolesAllowedFor(c.req.method, c.req.path.replace(/^.*\/api\/business/, '') || '/');
  if (!allowed.includes(c.var.businessRole)) {
    return c.json({ error: { code: 'forbidden_role', message: 'Votre rôle ne permet pas cette action.' } }, 403);
  }
  await next();
};

const scoped = new Hono<BusinessEnv>();
scoped.use('*', requireBusiness);
scoped.use('*', roleGuard);
scoped.route('/', summaryRoutes);
scoped.route('/', settingsRoutes);
scoped.route('/', faqRoutes);
scoped.route('/', conversationRoutes);
scoped.route('/', leadRoutes);
scoped.route('/', contentRoutes);

businessRoutes.route('/', account);
businessRoutes.route('/', scoped);
