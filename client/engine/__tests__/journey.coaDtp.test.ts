import { describe, expect, it } from "vitest";
import { journeyAt } from "@/engine/workflow/journey";
import { journeyFor } from "@/workflows/definitions";
import { ctx, runSteps, startFlow, withFrozenClock } from "./harness";
import { railProblems, walkRail } from "./railWalk";
import { DEMO_CHOICES, SCENARIOS } from "./scenarios";

/**
 * The CoAssist DTP journey (workflows/coassist/journey.ts), scenario by scenario. Each scenario is played with Next and Skip, and
 * the rail's "you are here" is pinned after every press. A denied PA swaps the approval and pricing steps for the cash offer.
 */
const trace = (name: string) => {
  const sc = SCENARIOS.find((s) => s.name === name)!;
  const run = walkRail(sc.flowType, { choices: { ...sc.choices, ...DEMO_CHOICES[name] } });
  return { run, steps: run.presses.map((p) => `${p.press} -> ${p.stepId}`) };
};

const SHARED_START = [
  "Next: REFERRAL_RECEIVED -> sms",
  "Skip: VERIFY_SMS -> otp",
  "Skip: VERIFY_OTP -> consent",
  "Skip: CONFIRM_CONSENT -> coverage",
  // The PA starts on its own once BI completes, so the CRM's two stages are two Next presses with no event for the PA.
  "Next: VIEW_STAGE -> pa_decision",
];
const SHARED_END = [
  "Skip: PATIENT_SETS_ADDRESS -> ship_date",
  "Skip: PATIENT_SELECTS_SHIP_DATE -> dispatch",
  "Next: FILL_RX -> preparing",
  "Next: READY_RX -> in_transit",
  "Next: SHIP_RX -> delivered",
  "Next: DELIVER_RX -> end",
];

describe("CoA_DTP journey", () => {
  it("approved: the patient re-verifies, picks pricing, and the highlight moves one step per press", () => {
    withFrozenClock(() => {
      const { run, steps } = trace("coa-dtp-pa-approved-retail");
      expect(steps).toEqual([
        ...SHARED_START,
        "Next: VIEW_STAGE -> approval_text",
        "Skip: VERIFY_PA_APPROVED_SMS -> approval_code",
        "Skip: VERIFY_PA_APPROVED_OTP -> pricing",
        "Skip: SELECT_PRICING_OPTION -> address",
        ...SHARED_END,
      ]);
      expect(railProblems(run)).toEqual([]);
      expect(run.data.pharmacyStatus).toBe("delivered");
    });
  });

  it("denied: the cash offer takes the place of approval and pricing, and the case still delivers", () => {
    withFrozenClock(() => {
      const { run, steps } = trace("coa-dtp-pa-denied-cash-offer");
      expect(steps).toEqual([
        ...SHARED_START,
        "Next: VIEW_STAGE -> cash_offer",
        "Next: SEND_CASH_OFFER -> cash_paid",
        "Skip: PATIENT_PAYS -> payment_verified",
        "Next: VERIFY_PAYMENT -> address",
        ...SHARED_END,
      ]);
      expect(railProblems(run)).toEqual([]);
      expect(run.data.pharmacyStatus).toBe("delivered");
    });
  });

  it("an approved case never shows the cash steps, and a denied one never shows the approval steps", () => {
    const ids = (pa: string) => journeyAt(journeyFor("CoA_DTP")!, { ...ctx(startFlow("CoA_DTP", { choices: { pa } })).workflowData }).phases.flatMap((p) => p.steps.map((s) => s.id));
    expect(ids("approved")).toEqual(expect.arrayContaining(["approval_text", "approval_code", "pricing"]));
    expect(ids("approved")).not.toContain("cash_offer");
    expect(ids("denied")).toEqual(expect.arrayContaining(["cash_offer", "cash_paid", "payment_verified"]));
    expect(ids("denied")).not.toContain("pricing");
  });

  // The other golden paths run on the same journey, in their own event order. Next and Skip follow the ladder, so these play the
  // scenario's own events and check every step ends done.
  for (const name of ["coa-dtp-pa-approved-self-pay", "coa-dtp-pa-approved-before-patient-consent"]) {
    it(`${name}: its own events finish every step`, () => {
      withFrozenClock(() => {
        const sc = SCENARIOS.find((s) => s.name === name)!;
        const actor = startFlow(sc.flowType, { choices: sc.choices });
        runSteps(actor, sc.steps);
        const view = journeyAt(journeyFor(sc.flowType)!, ctx(actor).workflowData);
        expect(view.phases.flatMap((p) => p.steps).filter((s) => s.status !== "done").map((s) => s.id)).toEqual([]);
        actor.stop();
      });
    });
  }
});
