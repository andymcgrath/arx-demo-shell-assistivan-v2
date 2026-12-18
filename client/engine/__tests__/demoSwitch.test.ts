import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Switching from a demo that picks fork branches to one on the same flow that picks none must not carry the picks over.
 * RESET keeps the running fork choices on purpose (Reset All replays the same demo), so a switch has to say it is replacing them.
 */
const store = new Map<string, string>();
const PICKS = { id: "picks", flow: "CoA_Copay", label: "x", choices: { pa: "denied" } };
const PLAIN = { id: "plain", flow: "CoA_Copay", label: "y" };

describe("switching demos on one flow", () => {
  beforeEach(() => {
    store.clear();
    vi.resetModules();
    vi.doMock("@/brand", async (orig) => {
      const real = await orig<typeof import("@/brand")>();
      const demos = [PICKS, PLAIN];
      return { ...real, BRAND: { ...real.BRAND, demos }, findDemo: (id?: string) => demos.find((d) => d.id === id) };
    });
    vi.stubGlobal("sessionStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
      clear: () => store.clear(),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  const choicesAfter = async (...ids: ("picks" | "plain")[]) => {
    const { startDemo } = await import("@/shell/demos");
    const { getWorkflowActor } = await import("@/engine/actorSingleton");
    for (const id of ids) startDemo(id === "picks" ? (PICKS as any) : (PLAIN as any));
    const actor = getWorkflowActor();
    const choices = (actor.getSnapshot().context as any).workflowData.choices;
    actor.stop();
    return choices;
  };

  it("a plain demo starts on the scenario's default branches", async () => {
    expect((await choicesAfter("plain")).pa).not.toBe("denied");
  });

  it("takes the demo's picks", async () => {
    expect(await choicesAfter("picks")).toMatchObject({ pa: "denied" });
  });

  it("drops them when the next demo has none", async () => {
    const fresh = await choicesAfter("plain");
    vi.resetModules();
    expect(await choicesAfter("picks", "plain")).toEqual(fresh);
  });
});
