import { describe, expect, it } from "vitest";
import type { FlowType } from "@/engine/types";
import { menuPaths, nextPath } from "@/engine/workflow/screens";
import { STANDARD_SCREENS } from "@/workflows/standard/screens";
import { screenMapFor } from "@/workflows/screenMaps";
import { ctx, runSteps, startFlow, withFrozenClock, type Step } from "./harness";
import { END_STATES, SCENARIOS } from "./scenarios";

/**
 * Triage's intake in the Standard (fax) scenario: other medications, allergies, a pharmacist call. The questions are the
 * patient's own taps, in order, after the PA is approved (CLAUDE.md rules 11 and 12). Golden paths only send events at the
 * right time, so these send them at the wrong time and expect the machine to ignore them.
 */
const FLOW: FlowType = "Fax_QS_PA_Approved";
const ENROLLED: Step[] = [{ type: "REFERRAL_RECEIVED" }, { type: "INVITE" }, { type: "VERIFY_SMS" }, { type: "VERIFY_OTP" }, { type: "CONFIRM_CONSENT" }];
const PA_SUBMITTED: Step[] = [...ENROLLED, { type: "COMPLETE_BI", result: "coverage_found" }, { type: "SUBMIT_PA" }];
const PA_APPROVED: Step[] = [...PA_SUBMITTED, { type: "APPROVE_PA" }];

const MEDS: Step = { type: "SUBMIT_ADDITIONAL_MEDICATIONS", medications: ["Metformin"] };
const ALLERGIES: Step = { type: "SUBMIT_ALLERGIES", allergies: ["Latex"] };
const CONSULT: Step = { type: "ANSWER_PHARMACIST_CONSULT", requested: false };
const INTAKE = [MEDS, ALLERGIES, CONSULT];

const accepts = (actor: ReturnType<typeof startFlow>, step: Step) => actor.getSnapshot().can(step as any);
const at = (steps: Step[]) => {
  const actor = startFlow(FLOW);
  runSteps(actor, steps);
  return actor;
};

describe("Standard Triage intake: ordering rules", () => {
  it("accepts no intake question before the PA is approved", () => {
    withFrozenClock(() => {
      for (const steps of [[], ENROLLED, PA_SUBMITTED]) {
        const actor = at(steps);
        expect(INTAKE.filter((s) => accepts(actor, s)).map((s) => s.type)).toEqual([]);
        actor.stop();
      }
    });
  });

  it("asks the questions in order: medications, then allergies, then the pharmacist", () => {
    withFrozenClock(() => {
      const approved = at(PA_APPROVED);
      expect(INTAKE.filter((s) => accepts(approved, s)).map((s) => s.type)).toEqual(["SUBMIT_ADDITIONAL_MEDICATIONS"]);
      const afterMeds = at([...PA_APPROVED, MEDS]);
      expect(INTAKE.filter((s) => accepts(afterMeds, s)).map((s) => s.type)).toEqual(["SUBMIT_ALLERGIES"]);
      const afterAllergies = at([...PA_APPROVED, MEDS, ALLERGIES]);
      expect(INTAKE.filter((s) => accepts(afterAllergies, s)).map((s) => s.type)).toEqual(["ANSWER_PHARMACIST_CONSULT"]);
      const done = at([...PA_APPROVED, ...INTAKE]);
      expect(INTAKE.filter((s) => accepts(done, s))).toEqual([]);
    });
  });

  it("records what the patient entered, and an empty answer still counts as asked", () => {
    withFrozenClock(() => {
      const d = ctx(at([...PA_APPROVED, MEDS, ALLERGIES, CONSULT])).workflowData;
      expect(d).toMatchObject({ additionalMedications: ["Metformin"], allergies: ["Latex"], pharmacistConsultRequested: false, pharmacistConsultAnswered: true });
      const none = ctx(at([...PA_APPROVED, { type: "SUBMIT_ADDITIONAL_MEDICATIONS", medications: [] }])).workflowData;
      expect(none).toMatchObject({ additionalMedicationsReviewed: true, additionalMedications: [] });
    });
  });

  it("does not hold the pharmacy back: a patient who skips the intake is still filled", () => {
    withFrozenClock(() => {
      const actor = at([...PA_APPROVED, { type: "SELECT_PHARMACY", pharmacy: { name: "Test Pharmacy" } }]);
      expect(accepts(actor, { type: "FILL_RX" })).toBe(true);
    });
  });

  it("is a Standard-only step: no other scenario takes the questions", () => {
    withFrozenClock(() => {
      for (const flow of ["CoA_DTP", "iAssist_PA_Approved", "Fax_PAP_Audit"] as FlowType[]) {
        const actor = startFlow(flow);
        expect(INTAKE.filter((s) => accepts(actor, s))).toEqual([]);
      }
    });
  });

  it("reaches its named end state", () => {
    withFrozenClock(() => {
      const scenario = SCENARIOS.find((s) => s.name === "fax-standard-triage-intake")!;
      const actor = startFlow(FLOW);
      expect(runSteps(actor, scenario.steps).filter((r) => !r.accepted)).toEqual([]);
      expect(END_STATES[scenario.endsAt](ctx(actor).workflowData)).toBe(true);
    });
  });
});

describe("Standard Triage intake: screen order", () => {
  const MAP = STANDARD_SCREENS;

  it("lists the three screens in the menu, in order, between PA approved and the address form", () => {
    const paths = menuPaths(MAP, FLOW);
    const from = paths.indexOf("/pa-approved");
    expect(paths.slice(from, from + 5)).toEqual(["/pa-approved", "/additional-medications", "/allergies", "/pharmacist-consult", "/delivery-address"]);
  });

  it("walks the catalog: each screen's successor is the next one in the list", () => {
    expect(nextPath(MAP, FLOW, "/pa-approved")).toBe("/additional-medications");
    expect(nextPath(MAP, FLOW, "/additional-medications")).toBe("/allergies");
    expect(nextPath(MAP, FLOW, "/allergies")).toBe("/pharmacist-consult");
    expect(nextPath(MAP, FLOW, "/pharmacist-consult")).toBe("/delivery-address");
    expect(nextPath(MAP, FLOW, "/not-a-screen")).toBeUndefined();
  });

  it("keeps the patient on each screen while the machine moves on (they are tap-reached)", () => {
    for (const path of ["/additional-medications", "/allergies", "/pharmacist-consult"]) {
      expect(MAP.screens.find((s) => s.path === path)?.sticky).toBe(true);
    }
  });

  it("is the map the patient portal reads for a Standard case", () => {
    expect(screenMapFor(FLOW)).toBe(MAP);
  });

  it("shows every screen a Standard scenario visits", () => {
    withFrozenClock(() => {
      const inMenu = new Set(menuPaths(MAP, FLOW));
      const hidden = new Set(MAP.hidden);
      const visited = new Set<string>();
      for (const scenario of SCENARIOS.filter((s) => s.flowType === FLOW)) {
        const actor = startFlow(FLOW, scenario.choices ? { choices: scenario.choices } : {});
        for (const record of runSteps(actor, scenario.steps)) visited.add(record.route);
        actor.stop();
      }
      expect([...visited].filter((p) => !inMenu.has(p) && !hidden.has(p))).toEqual([]);
    });
  });
});
