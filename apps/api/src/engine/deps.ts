/** Dépendances injectables du moteur (tests = mocks ; production = wiring.ts). */
import type { BotAccess, Messenger } from "../../../../packages/shared/src/contracts";
import type { EngineStore } from "./types";

export interface RateLimiter {
  /** true = autorisé, false = limite dépassée. */
  allow(key: string, limit: number, windowSec: number): Promise<boolean>;
}

export interface EngineDeps {
  store: EngineStore;
  messenger: Messenger;
  getBotAccess(botId: string): Promise<BotAccess>;
  rateLimiter: RateLimiter;
  normalizePhone(raw: string): string;
  now(): Date;
  log(level: "info" | "warn" | "error", msg: string, extra?: Record<string, unknown>): void;
}

/** Fenêtre gratuite « Click-to-WhatsApp » : 72 h après le clic sur la publicité (documentation Meta). */
export const CTWA_WINDOW_HOURS = 72;
