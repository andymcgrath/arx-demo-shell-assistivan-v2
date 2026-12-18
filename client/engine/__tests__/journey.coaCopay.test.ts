import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { setRecipeOverride } from "@/engine/workflow/recipeOverride";
import { jumpEvents, stageList } from "@/shell/stageJump";
import { journeyAt } from "@/engine/workflow/journey";
import { journeyFor } from "@/workflows/definitions";
import { ctx, startFlow, withFrozenClock } from "./harness";
import { railProblems, walkRail } from "./railWalk";

/**
 * The CoAssist Copay journey (workflows/coassist/journey.ts). The plain path is DTP's. The Bridge demo (a denied PA, the appeal, a
 * free supply, then a second shipment) runs on its own recipe, in an eRx and a fax version, and the rail follows it step by step.
 */
const demos = JSON.parse(fs.readFileSync(path.resolve(__dirname, "../../../brands/assistivan/brand.json"), "utf8")).demos as { id: string; choices: Record<string, string>; recipe: any }[];
const bridge = (id: string) => demos.find((d) => d.id === id)!;
const trace = (demo: { choices: Record<string, string>; recipe: any }, choices = demo.choices) => {
  const run = walkRail("CoA_Copay", { choices, recipe: demo.recipe });
  return { run, steps: run.presses.map((p) => `${p.press} -> ${p.stepId}`) };
};

const START = [
  "Next: REFERRAL_RECEIVED -> sms",
  "Skip: VERIFY_SMS -> otp",
  "Skip: VERIFY_OTP -> signature",
  "Skip: CAPTURE_SIGNATURE -> insurance_card",
  "Skip: UPLOAD_INSURANCE -> consent",
  "Skip: CONFIRM_CONSENT -> coverage",
  "Next: VIEW_STAGE -> pa_form_opened",
  "Next: OPEN_PA_FORM_LINK -> pa_form_verified",
  "Next: VERIFY_PRESCRIBER -> pa_form_submitted",
  "Next: SUBMIT_PA_FORM -> pa_decision",
  "Next: VIEW_STAGE -> appeal_filed",
];
const FIRST_SHIPMENT = [
  "Skip: VERIFY_BRIDGE_SMS -> bridge_copay",
  "Skip: SELECT_SELF_PAY -> address",
  "Skip: PATIENT_SETS_ADDRESS -> ship_date",
  "Skip: PATIENT_SELECTS_SHIP_DATE -> dispatch",
  "Next: FILL_RX -> preparing",
  "Next: READY_RX -> in_transit",
  "Next: SHIP_RX -> delivered",
  "Next: DELIVER_RX -> appeal_decision",
  "Next: VIEW_STAGE -> second_start",
];
const SECOND_SHIPMENT = [
  "Skip: PATIENT_SETS_ADDRESS -> second_date",
  "Skip: PATIENT_SELECTS_SHIP_DATE -> second_dispatch",
  "Next: FILL_RX -> second_preparing",
  "Next: READY_RX -> second_transit",
  "Next: SHIP_RX -> second_delivered",
  "Next: DELIVER_RX -> end",
];

describe("CoA_Copay journey", () => {
  it("Bridge over eRx: the system sends the Bridge text and starts the second shipment on timers", () => {
    withFrozenClock(() => {
      const { run, steps } = trace(bridge("coassist-copay-bridge"));
      expect(steps).toEqual([...START, "Wait -> bridge_text", "Wait -> bridge_verified", ...FIRST_SHIPMENT, "Wait -> second_address", ...SECOND_SHIPMENT]);
      expect(railProblems(run)).toEqual([]);
      expect(run.data.dispenseLeg).toBe(2);
      expect(run.data.pharmacyStatus).toBe("delivered");
    });
  });

  it("Bridge over fax: a person sends the Bridge text and starts the second shipment", () => {
    withFrozenClock(() => {
      const { run, steps } = trace(bridge("coassist-copay-bridge-fax"));
      expect(steps).toEqual([...START, "Wait -> bridge_text", "Next: SEND_BRIDGE -> bridge_verified", ...FIRST_SHIPMENT, "Next: START_SECOND_LEG -> second_address", ...SECOND_SHIPMENT]);
      expect(railProblems(run)).toEqual([]);
    });
  });

  it("a denied appeal leaves the patient on the Bridge: no second shipment, and the rail ends on the appeal decision", () => {
    withFrozenClock(() => {
      const demo = bridge("coassist-copay-bridge");
      const { run, steps } = trace(demo, { ...demo.choices, appeal: "denied" });
      expect(steps.slice(-3)).toEqual(["Next: SHIP_RX -> delivered", "Next: DELIVER_RX -> appeal_decision", "Next: VIEW_STAGE -> end"]);
      expect(steps.some((s) => s.includes("second_"))).toBe(false);
      expect(railProblems(run)).toEqual([]);
      expect(run.data.appealStatus).toBe("denied");
    });
  });

  it("the plain Copay path shows no Bridge, appeal or second-shipment steps, and the plain denial shows the cash offer", () => {
    const ids = (choices: Record<string, string>) => journeyAt(journeyFor("CoA_Copay")!, ctx(startFlow("CoA_Copay", { choices })).workflowData).phases.flatMap((p) => p.steps.map((s) => s.id));
    const plain = ids({ bi: "pharmacy_covered", pa: "approved" });
    expect(plain).toContain("pricing");
    expect(plain.filter((id) => /bridge|appeal|second|signature|pa_form/.test(id))).toEqual([]);
    const denied = ids({ bi: "pharmacy_covered", pa: "denied" });
    expect(denied).toEqual(expect.arrayContaining(["cash_offer", "cash_paid", "payment_verified"]));
    expect(denied.filter((id) => /bridge|appeal|second/.test(id))).toEqual([]);
  });

  it("the Bridge ladder has one rung per stage, and its last rung lands on the second delivery (or stops at the appeal when it is denied)", () => {
    withFrozenClock(() => {
      for (const [appeal, last] of [["approved", 15], ["denied", 10]] as const) {
        const demo = bridge("coassist-copay-bridge");
        const choices = { ...demo.choices, appeal };
        setRecipeOverride("CoA_Copay", demo.recipe);
        const stages = stageList("CoA_Copay", choices);
        const events = jumpEvents("CoA_Copay", stages.length, choices);
        setRecipeOverride("CoA_Copay", undefined);
        expect(stages).toHaveLength(last);
        setRecipeOverride("CoA_Copay", demo.recipe);
        const fresh = startFlow("CoA_Copay", { choices });
        for (const e of events) expect(fresh.getSnapshot().can(e as any), `${e.type} is refused`).toBe(true), fresh.send(e as any);
        const d = ctx(fresh).workflowData;
        expect(d.appealStatus).toBe(appeal);
        expect(d.pharmacyStatus).toBe("delivered");
        expect(d.dispenseLeg).toBe(appeal === "approved" ? 2 : undefined);
        setRecipeOverride("CoA_Copay", undefined);
        fresh.stop();
      }
    });
  });
});
