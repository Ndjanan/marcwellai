import { beforeEach, describe, expect, it } from "vitest";
import { EngineActionError, resumeBot, sendBusinessReply } from "../../apps/api/src/engine/actions";
import { BUSINESS_ID, makeWorld, type World } from "./helpers";

let w: World;
beforeEach(async () => { w = makeWorld(); await w.say("je veux négocier"); w.messenger.clear(); });
const convId = () => w.store.conversations[0].id;

describe("actions du tableau de bord", () => {
  it("Marc-Well répond : message envoyé et enregistré, bot en pause", async () => {
    await sendBusinessReply(w.deps, convId(), "Bonjour, je vous écris ici.", { businessId: BUSINESS_ID });
    expect(w.messenger.last()).toBe("Bonjour, je vous écris ici.");
    expect(w.store.messages.at(-1)).toMatchObject({ sender: "business", direction: "outbound" });
    expect(w.store.conversations[0].status).toBe("human_handover");
  });
  it("refuse un commerce qui n'est pas le propriétaire de la conversation", async () => {
    await expect(sendBusinessReply(w.deps, convId(), "salut", { businessId: "autre" })).rejects.toMatchObject({ code: "not_found" });
  });
  it("refuse un message vide, un client désinscrit, et la fenêtre de 24 h fermée", async () => {
    await expect(sendBusinessReply(w.deps, convId(), "  ", { businessId: BUSINESS_ID })).rejects.toBeInstanceOf(EngineActionError);
    w.clock.now = new Date("2026-11-25T08:00:00Z");
    await expect(sendBusinessReply(w.deps, convId(), "salut", { businessId: BUSINESS_ID })).rejects.toMatchObject({ code: "window_closed" });
    w.clock.now = new Date("2026-11-23T08:30:00Z");
    w.store.contacts[0].optedOutAt = "2026-11-23T08:10:00Z";
    await expect(sendBusinessReply(w.deps, convId(), "salut", { businessId: BUSINESS_ID })).rejects.toMatchObject({ code: "opted_out" });
  });
  it("rendre la main : l'assistant repart du menu", async () => {
    await resumeBot(w.deps, convId(), { businessId: BUSINESS_ID });
    expect(w.store.conversations[0].status).toBe("open");
    expect(await w.say("prix")).toContain("Voici les services");
  });
});
