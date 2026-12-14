import { describe, expect, it } from "vitest";
import { journeyAt } from "@/engine/workflow/journey";
import { journeyFor } from "@/workflows/definitions";
import { ctx, runSteps, startFlow, withFrozenClock } from "./harness";
import { railProblems, walkRail } from "./railWalk";
import { SCENARIOS } from "./scenarios";

/**
 * The iAssist journey (workflows/iassist/journey.ts), scenario by scenario. Next and Skip follow the ladder, which picks self-pay,
 * so the payment steps join the rail at the pick. A retail pick has no payment, so the scenario's own events finish a shorter rail.
 */
const flow = "iAssist_PA_Approved";
const remaining = (name: string) => {
  const sc = SCENARIOS.find((s) => s.name === name)!;
  const actor = startFlow(flow, { choices: sc.choices });
  runSteps(actor, sc.steps);
  const view = journeyAt(journeyFor(flow)!, ctx(actor).workflowData);
  actor.stop();
  return view.phases.flatMap((p) => p.steps).filter((s) => s.status !== "done").map((s) => s.id);
};

describe("iAssist_PA_Approved journey", () => {
  it("Next and Skip move the highlight one step per press, and the payment steps join at the self-pay pick", () => {
    withFrozenClock(() => {
      const run = walkRail(flow);
      expect(run.presses.map((p) => `${p.press} -> ${p.stepId}`)).toEqual([
        "Next: REFERRAL_RECEIVED -> sms",
        "Skip: VERIFY_SMS -> otp",
        "Skip: VERIFY_OTP -> consent",
        "Skip: CONFIRM_CONSENT -> coverage",
        "Next: VIEW_STAGE -> pa_decision",
        "Next: VIEW_STAGE -> approval_text",
        "Skip: VERIFY_PA_APPROVED_SMS -> approval_code",
        "Skip: VERIFY_PA_APPROVED_OTP -> pricing",
        "Skip: SELECT_SELF_PAY -> address",
        "Skip: PATIENT_SETS_ADDRESS -> ship_date",
        "Skip: PATIENT_SELECTS_SHIP_DATE -> pay",
        "Skip: PATIENT_PAYS -> payment_verified",
        "Skip: VERIFY_PAYMENT -> dispatch",
        "Next: FILL_RX -> preparing",
        "Next: READY_RX -> in_transit",
        "Next: SHIP_RX -> delivered",
        "Next: DELIVER_RX -> end",
      ]);
      expect(railProblems(run)).toEqual([]);
      expect(run.data.pharmacyStatus).toBe("delivered");
    });
  });

  it("the payment steps are not on the rail before a pick, and stay off it for a retail pick", () => {
    withFrozenClock(() => {
      const ids = (steps: any[]) => {
        const actor = startFlow(flow);
        runSteps(actor, steps);
        return journeyAt(journeyFor(flow)!, ctx(actor).workflowData).phases.flatMap((p) => p.steps.map((s) => s.id));
      };
      expect(ids([])).not.toContain("pay");
      expect(ids([{ type: "REFERRAL_RECEIVED" }])).not.toContain("payment_verified");
    });
  });

  it("retail: the scenario's own events finish every step", () => {
    withFrozenClock(() => expect(remaining("iassist-pa-approved")).toEqual([]));
  });

  it("self-pay, PA approved before consent: the scenario's own events finish every step", () => {
    withFrozenClock(() => expect(remaining("iassist-pa-approved-before-patient-consent")).toEqual([]));
  });
});
