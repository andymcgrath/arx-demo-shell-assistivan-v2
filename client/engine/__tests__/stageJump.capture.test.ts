import { afterEach, describe, expect, it } from "vitest";
import { ENROLLMENT_CAPTURE_FULL } from "@/engine/workflow/components";
import { setRecipeOverride } from "@/engine/workflow/recipeOverride";
import { triggerRows } from "@/engine/workflow/triggers";
import { nextStep } from "@/shell/guidedNav";
import { jumpEvents } from "@/shell/stageJump";
import { defaultPayload } from "@/shell/triggerPayloads";
import { definitionFor } from "@/workflows/definitions";
import { stageMapFor } from "@/workflows/stageMaps";
import { ctx, startFlow, withFrozenClock } from "./harness";

/**
 * A demo can lay its own recipe over a scenario (`setRecipeOverride`). One that captures the signature and the insurance upload
 * puts both before the consent. The machine reads the scenario with that recipe, so the stage ladder and Skip must too: Skip once
 * sent CONFIRM_CONSENT on such a demo and the machine refused it.
 */

const FLOW = "CoA_Copay" as const;

const withCaptureRecipe = () => {
  const base = definitionFor(FLOW)!.scenarios[FLOW]!.recipe!.modules;
  setRecipeOverride(FLOW, {
    modules: base.map((m) => (m.id === "enrollment" ? { ...m, props: { ...(m.props ?? {}), capture: ENROLLMENT_CAPTURE_FULL } } : m)),
  });
};

afterEach(() => setRecipeOverride(FLOW, undefined));

describe("a demo's signature capture", () => {
  it("is in the ladder before the consent, and not without the recipe", () => {
    const plain = jumpEvents(FLOW, 3, undefined).map((e) => e.type);
    expect(plain).not.toContain("CAPTURE_SIGNATURE");
    withCaptureRecipe();
    const types = jumpEvents(FLOW, 3, undefined).map((e) => e.type);
    expect(types.slice(types.indexOf("VERIFY_OTP") + 1, types.indexOf("CONFIRM_CONSENT") + 1)).toEqual(["CAPTURE_SIGNATURE", "UPLOAD_INSURANCE", "CONFIRM_CONSENT"]);
  });

  it("is sent by Skip on Consent, in order, and the machine takes every event", () => {
    withFrozenClock(() => {
      withCaptureRecipe();
      const actor = startFlow(FLOW);
      actor.send({ type: "REFERRAL_RECEIVED", portal: "crm" } as any);
      const data = ctx(actor).workflowData;
      const step = nextStep(FLOW, data, triggerRows(definitionFor(FLOW)!, data, stageMapFor(FLOW), defaultPayload));
      expect(step.kind).toBe("patient");
      if (step.kind !== "patient") return;
      expect(step.skip.events.map((e) => e.type)).toEqual(["VERIFY_SMS", "VERIFY_OTP", "CAPTURE_SIGNATURE", "UPLOAD_INSURANCE", "CONFIRM_CONSENT"]);
      for (const e of step.skip.events) {
        expect(actor.getSnapshot().can(e as any), `${e.type} is refused`).toBe(true);
        actor.send(e as any);
      }
      expect(ctx(actor).workflowData.consentStatus).toBe("confirmed");
      actor.stop();
    });
  });
});
