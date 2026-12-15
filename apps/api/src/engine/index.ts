/**
 * Point d'entrée du moteur WhatsApp.
 *   handleIncoming(env, job)            — traite un message entrant
 *   handleQueueBatch(batch, env, ctx)   — consommateur de la Queue (engine/queue.ts)
 *   sendBusinessReply / resumeBot       — pour le tableau de bord (passer `{ businessId }` issu du JWT)
 */
import type { IncomingJob } from "../../../../packages/shared/src/contracts";
import type { Bindings } from "../env";
import * as actions from "./actions";
import { handleIncomingWith, type HandleResult } from "./handle";
import { defaultDeps } from "./wiring";

export async function handleIncoming(env: Bindings, job: IncomingJob): Promise<HandleResult> {
  return handleIncomingWith(defaultDeps(env), job);
}
export const sendBusinessReply = (env: Bindings, conversationId: string, text: string, opts: actions.ActionOpts = {}) => actions.sendBusinessReply(defaultDeps(env), conversationId, text, opts);
export const resumeBot = (env: Bindings, conversationId: string, opts: actions.ActionOpts = {}) => actions.resumeBot(defaultDeps(env), conversationId, opts);

export { EngineActionError } from "./actions";
export type { ActionOpts } from "./actions";
export type { HandleResult } from "./handle";
export { handleQueueBatch } from "./queue";
