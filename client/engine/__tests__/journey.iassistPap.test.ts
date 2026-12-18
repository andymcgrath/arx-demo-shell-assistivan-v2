import { describe, expect, it } from "vitest";
import { journeyAt } from "@/engine/workflow/journey";
import { jumpEvents, stageList } from "@/shell/stageJump";
import { journeyFor } from "@/workflows/definitions";
import { ctx, runSteps, startFlow, withFrozenClock } from "./harness";
import { railProblems, walkRail } from "./railWalk";
import { SCENARIOS } from "./scenarios";

/**
 * The iAssist appeal journey (workflows/iassist/journey.ts, IA_PAP_JOURNEY): the PA is denied, a rule built in the Rules portal
 * files the appeal, an approved appeal unlocks the infusion, and the order ships.
 */
const flow = "iAssist_PAP";

describe("iAssist_PAP journey", () => {
  it("Next and Skip move the highlight one step per press, from the denial through delivery", () => {
    withFrozenClock(() => {
      const run = walkRail(flow);
      expect(run.presses.map((p) => `${p.press} -> ${p.stepId}`)).toEqual([
        "Next: REFERRAL_RECEIVED -> sms",
        "Skip: VERIFY_SMS -> otp",
        "Skip: VERIFY_OTP -> consent",
        "Skip: CONFIRM_CONSENT -> coverage",
        "Next: VIEW_STAGE -> pa_decision",
        "Next: VIEW_STAGE -> appeal_rule",
        "Next: SET_APPEAL_RULE -> appeal_filed",
        "Wait -> appeal_decision",
        "Next: VIEW_STAGE -> site_of_care",
        "Next: SELECT_PHARMACY -> infusion_date",
        "Skip: PATIENT_SELECTS_INFUSION_DATE -> dispatch",
        "Next: FILL_RX -> preparing",
        "Next: READY_RX -> in_transit",
        "Next: SHIP_RX -> delivered",
        "Next: DELIVER_RX -> end",
      ]);
      expect(railProblems(run)).toEqual([]);
      expect(run.data.paStatus).toBe("denied");
      expect(run.data.pharmacyStatus).toBe("delivered");
    });
  });

  it("Next does not fire the pharmacy fill while the patient has not picked the infusion date", () => {
    withFrozenClock(() => {
      const run = walkRail(flow);
      const at = run.presses.findIndex((p) => p.stepId === "infusion_date");
      expect(run.presses[at + 1].press).toMatch(/^Skip: PATIENT_SELECTS_INFUSION_DATE/);
    });
  });

  it("the scenario's own events finish every step", () => {
    withFrozenClock(() => {
      const sc = SCENARIOS.find((s) => s.name === "iassist-pa-denied-appeal")!;
      const actor = startFlow(flow, { choices: sc.choices });
      // The golden path files the appeal directly and picks the date with no payload. The demo turns the rule on first and sends a date.
      runSteps(
        actor,
        sc.steps.flatMap((e) => (e.type === "INITIATE_APPEAL" ? [{ type: "SET_APPEAL_RULE", active: true }, e] : e.type === "PATIENT_SELECTS_INFUSION_DATE" ? [{ ...e, date: "2026-02-01T09:00:00.000Z" }] : [e])),
      );
      const view = journeyAt(journeyFor(flow)!, ctx(actor).workflowData);
      expect(view.phases.flatMap((p) => p.steps).filter((s) => s.status !== "done").map((s) => s.id)).toEqual([]);
      actor.stop();
    });
  });

  it("the ladder runs to delivery, one rung per stage, and the machine takes every event", () => {
    withFrozenClock(() => {
      const stages = stageList(flow, {});
      expect(stages[stages.length - 1]?.label).toBe("Medication Delivered");
      const actor = startFlow(flow);
      for (const e of jumpEvents(flow, stages.length, {})) {
        expect(actor.getSnapshot().can(e as any), `${e.type} is refused`).toBe(true);
        actor.send(e as any);
      }
      expect(ctx(actor).workflowData.pharmacyStatus).toBe("delivered");
      actor.stop();
    });
  });
});
