import { describe, expect, it } from "vitest";
import { eventFor, outcomeOf, triggerRows } from "@/engine/workflow/triggers";
import { nextStep } from "@/shell/guidedNav";
import { firstUnfinishedStage } from "@/shell/stageAt";
import { jumpEvents } from "@/shell/stageJump";
import { defaultPayload } from "@/shell/triggerPayloads";
import { definitionFor } from "@/workflows/definitions";
import { stageMapFor } from "@/workflows/stageMaps";
import { END_STATES, SCENARIOS, type Scenario } from "./scenarios";
import type { WorkflowData } from "@/engine/types";
import { SimulatedClock, ctx, startFlow, withFrozenClock } from "./harness";

/**
 * Skip (shell/guidedNav.ts, `skip` on a patient step). When the next thing is the patient's own tap, the presenter can do it in
 * the patient's place. This plays every golden path with Next for the back-office steps and Skip for the patient's, and checks
 * each Skip: every event it names is a real machine event the machine takes in order, each Skip moves the case, and the story
 * still reaches its named end state. A scenario where a patient step has no safe Skip is listed in NO_SAFE_SKIP with the reason.
 */

const DEMO_CHOICES: Record<string, Record<string, string>> = {
  "coa-dtp-pa-denied-cash-offer": { pa: "denied" },
  "coa-coverage-2-medical-covered-provider-transfer": { bi: "medical_covered" },
  "coa-coverage-3-no-coverage-cash-pay": { bi: "no_coverage" },
};

/** Golden paths the Skip walk cannot finish, with the reason. An entry that now passes fails the test, so the list only shrinks. */
const NO_SAFE_SKIP: Record<string, { reason: string; holds?: string }> = {
  "fax-standard-pa-denied": { reason: "the Standard scenario has no denied branch, so no step leads to a denied PA" },
  "coa-dtp-pa-denied-cash-offer": { reason: "Next calls it a patient step, but the next step is the agent's PA decision, and the ladder only knows the approved path", holds: "APPROVE_PA" },
  "iassist-buy-and-bill-pap": { reason: "Next calls it a patient step, but the next step is the provider's PAP approval, which has no row", holds: "APPROVE_PAP" },
};

/**
 * End states that depend on an answer the story gives. Skip answers with the ladder's own sample (no medications, no pharmacist
 * consult), so these check the steps were taken, not the story's answers.
 */
const SKIP_END_STATES: Partial<Record<Scenario["endsAt"], (d: WorkflowData) => boolean>> = {
  triage_intake_answered: (d) => d.pharmacyStatus === "delivered" && !!d.additionalMedicationsReviewed && !!d.allergiesReviewed && !!d.pharmacistConsultAnswered,
};
const endState = (s: Scenario) => SKIP_END_STATES[s.endsAt] ?? END_STATES[s.endsAt];

interface Walk {
  choices: Record<string, string> | undefined;
  started: Record<string, string>;
  stuck?: string;
  reached: boolean;
  skips: { events: string[] }[];
  log: string[];
}

function walkWithSkip(scenario: Scenario): Walk {
  const clock = new SimulatedClock();
  const choices = { ...scenario.choices, ...DEMO_CHOICES[scenario.name] };
  const actor = startFlow(scenario.flowType, { clock, ...(Object.keys(choices).length ? { choices } : {}) });
  const def = definitionFor(scenario.flowType)!;
  const stages = stageMapFor(scenario.flowType);
  const data = () => ctx(actor).workflowData;
  const log: string[] = [];
  const skips: { events: string[] }[] = [];
  let lastSkip = "";
  const finish = (stuck?: string): Walk => {
    const reached = endState(scenario)(data());
    const end = data().choices;
    actor.stop();
    return { stuck, reached, skips, log, choices: end, started: choices };
  };

  for (let guard = 0; guard < 120; guard++) {
    if (endState(scenario)(data())) return finish();
    const next = nextStep(scenario.flowType, data(), triggerRows(def, data(), stages, defaultPayload));
    if (next.kind === "fire") {
      log.push(`Next: ${next.row.event}`);
      actor.send(eventFor({ ...next.row, payload: { ...next.row.payload, ...defaultPayload(next.row.event, data()) } }) as any);
      if (next.row.kind === "agent") {
        clock.increment((next.row.reveals?.afterMs ?? 0) + 1);
        actor.send({ type: "LEAVE_STAGE", portal: "crm", stage: next.row.stage } as any);
      }
      continue;
    }
    if (next.kind === "wait") {
      const before = JSON.stringify(data());
      clock.increment((next.row.reveals?.afterMs ?? 0) + 1);
      if (JSON.stringify(data()) === before) return finish(`Next waits for ${next.row.event} and it never ran. ${log.join(", ")}`);
      continue;
    }
    if (next.kind === "done") return finish(`Next says done, the end state is not reached. ${log.join(", ")}`);

    // The patient's turn: Skip.
    if (next.skip.blocked) {
      // The phone may still need time to pass (a delayed step lights Next up).
      const quiet = JSON.stringify(data());
      clock.increment(30_000);
      if (JSON.stringify(data()) !== quiet) continue;
      const dump = process.env.DBG ? ` DUMP todo=${firstUnfinishedStage(scenario.flowType, data().choices, data())} ` + jumpEvents(scenario.flowType, firstUnfinishedStage(scenario.flowType, data().choices, data()) ?? 2, data().choices).map((e) => `${e.type}:${e.portal}:${outcomeOf(def, data(), e as any).allowed}`).join(" ") + " rows=" + triggerRows(def, data(), stages, defaultPayload).map((r) => r.kind + ":" + r.event).join(",") : "";
      return finish(`Skip has nothing to send at "${next.hint}": ${next.skip.blocked}. ${log.join(", ")}${dump}`);
    }
    const before = JSON.stringify(data());
    // The events keep the stage's ladder order, and a second Skip never repeats the first.
    const order = jumpEvents(scenario.flowType, firstUnfinishedStage(scenario.flowType, data().choices, data()) ?? 2, data().choices).map((e) => e.type);
    const at = next.skip.events.map((e) => order.indexOf(e.type));
    if (at.some((i, k) => i < 0 || (k > 0 && i <= at[k - 1]))) return finish(`Skip's events are out of ladder order: ${next.skip.events.map((e) => e.type).join(", ")}. ${log.join(", ")}`);
    const key = next.skip.events.map((e) => e.type).join("+");
    if (key === lastSkip) return finish(`Skip sent ${key} twice running. ${log.join(", ")}`);
    lastSkip = key;
    for (const e of next.skip.events) {
      if (!actor.getSnapshot().can(e as any)) return finish(`Skip sends ${e.type} and the machine refuses it. ${log.join(", ")}`);
      actor.send(e as any);
    }
    if (JSON.stringify(data()) === before) return finish(`Skip sent ${next.skip.events.map((e) => e.type).join(", ")} and the case did not move. ${log.join(", ")}`);
    skips.push({ events: next.skip.events.map((e) => e.type) });
    log.push(`Skip: ${next.skip.events.map((e) => e.type).join("+")}`);
  }
  return finish(`did not finish. ${log.join(", ")}`);
}

describe("Skip finishes every scenario", () => {
  for (const scenario of SCENARIOS) {
    it(`${scenario.name}: Next and Skip reach ${scenario.endsAt}`, () => {
      withFrozenClock(() => {
        const run = walkWithSkip(scenario);
        if (NO_SAFE_SKIP[scenario.name]) {
          expect({ name: scenario.name, reached: run.reached }, `${scenario.name} now finishes. Delete it from NO_SAFE_SKIP.`).toEqual({ name: scenario.name, reached: false });
          const holds = NO_SAFE_SKIP[scenario.name].holds;
          if (holds) expect(run.stuck ?? "", NO_SAFE_SKIP[scenario.name].reason).toContain(`${holds} comes first`);
          return;
        }
        expect({ stuck: run.stuck, reached: run.reached }).toEqual({ stuck: undefined, reached: true });
        // A fork's pick stays where the demo put it. Skip never changes it.
        for (const [fork, pick] of Object.entries(run.started)) expect(run.choices?.[fork], `${scenario.name}: Skip changed the ${fork} pick`).toBe(pick);
      });
    });
  }
});

describe("what Skip sends", () => {
  const startAtPatientTurn = (flowType: any, steps: any[]) => {
    const actor = startFlow(flowType);
    for (const s of steps) actor.send(s);
    return actor;
  };
  const stepOf = (actor: any, flowType: any) => {
    const data = ctx(actor).workflowData;
    return nextStep(flowType, data, triggerRows(definitionFor(flowType)!, data, stageMapFor(flowType), defaultPayload));
  };

  it("on Consent sends the text, the code and the consent, in that order, and stops there", () => {
    withFrozenClock(() => {
      const actor = startAtPatientTurn("Fax_QS_PA_Approved", [
        { type: "REFERRAL_RECEIVED", portal: "crm" },
        { type: "INVITE", portal: "crm" },
      ]);
      const step = stepOf(actor, "Fax_QS_PA_Approved");
      expect(step.kind).toBe("patient");
      if (step.kind !== "patient") return;
      expect(step.skip.events.map((e) => e.type)).toEqual(["VERIFY_SMS", "VERIFY_OTP", "CONFIRM_CONSENT"]);
      expect(step.hint).toMatch(/^Continue on the phone/);
      for (const e of step.skip.events) actor.send(e as any);
      expect(ctx(actor).workflowData.consentStatus).toBe("confirmed");
      actor.stop();
    });
  });

  it("sends only what the patient has not done: after the text is verified it sends the code and the consent", () => {
    withFrozenClock(() => {
      const actor = startAtPatientTurn("Fax_QS_PA_Approved", [
        { type: "REFERRAL_RECEIVED", portal: "crm" },
        { type: "INVITE", portal: "crm" },
        { type: "VERIFY_SMS", portal: "patient" },
      ]);
      const step = stepOf(actor, "Fax_QS_PA_Approved");
      expect(step.kind === "patient" && step.skip.events.map((e) => e.type)).toEqual(["VERIFY_OTP", "CONFIRM_CONSENT"]);
      actor.stop();
    });
  });

  it("answers the Standard intake in order and leaves the pharmacy to Next", () => {
    withFrozenClock(() => {
      const actor = startAtPatientTurn("Fax_QS_PA_Approved", [
        { type: "REFERRAL_RECEIVED", portal: "crm" },
        { type: "INVITE", portal: "crm" },
        { type: "VERIFY_SMS", portal: "patient" },
        { type: "VERIFY_OTP", portal: "patient" },
        { type: "CONFIRM_CONSENT", portal: "patient" },
        { type: "COMPLETE_BI", portal: "crm", result: "coverage_found" },
        { type: "SUBMIT_PA", portal: "provider" },
        { type: "APPROVE_PA", portal: "crm" },
        { type: "ANNOUNCE_PA_APPROVED", portal: "crm" },
      ]);
      const step = stepOf(actor, "Fax_QS_PA_Approved");
      expect(step.kind === "patient" && step.skip.events.map((e) => e.type)).toEqual([
        "SUBMIT_ADDITIONAL_MEDICATIONS",
        "SUBMIT_ALLERGIES",
        "ANSWER_PHARMACIST_CONSULT",
      ]);
      actor.stop();
    });
  });
});
