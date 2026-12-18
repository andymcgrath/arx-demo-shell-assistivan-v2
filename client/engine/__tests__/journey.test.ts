import { describe, expect, it } from "vitest";
import type { FlowType } from "@/engine/types";
import { journeyAt, journeyProblems } from "@/engine/workflow/journey";
import { WORKFLOW_DEFINITIONS, definitionFor } from "@/workflows/definitions";
import { STANDARD_JOURNEY } from "@/workflows/standard/journey";
import { ctx, runSteps, startFlow, withFrozenClock, type Step } from "./harness";
import { SCENARIOS } from "./scenarios";

/**
 * The journey a workflow tells (workflows/standard/journey.ts) is metadata on the definition: each step has a label, a `done`
 * judged on the case's data, and what is happening behind it. The "behind the scenes" panel reads it.
 */
const FLOW: FlowType = "Fax_QS_PA_Approved";
const at = (steps: Step[]) => {
  const actor = startFlow(FLOW);
  runSteps(actor, steps);
  return ctx(actor).workflowData;
};
const current = (steps: Step[]) => {
  const view = journeyAt(STANDARD_JOURNEY, at(steps));
  const phase = view.phases[view.phaseIndex];
  return { phase: phase.name, step: phase.steps.find((s) => s.status === "current")?.label };
};

describe("journey metadata", () => {
  it("is sound: unique step ids, and a label and an explainer for every step", () => {
    expect(journeyProblems(STANDARD_JOURNEY)).toEqual([]);
  });

  it("is on the Standard definition, read through the definition and not by flow name", () => {
    expect(definitionFor(FLOW)?.journey).toBe(STANDARD_JOURNEY);
    for (const def of WORKFLOW_DEFINITIONS.filter((d) => d.id !== "standard")) expect(def.journey).toBeUndefined();
  });

  it("keeps the client's names out of the explainers", () => {
    const text = STANDARD_JOURNEY.flatMap((p) => p.steps.map((s) => `${s.label} ${s.explainer}`)).join(" ");
    expect(text).not.toMatch(/Assistivan|Accredo|AssistRx/);
  });

  it("flags a repeated id, a missing explainer, and an empty phase", () => {
    const bad = [
      { name: "A", steps: [{ id: "x", label: "One", done: () => true, explainer: "words" }, { id: "x", label: "Two", done: () => true, explainer: " " }] },
      { name: "B", steps: [] },
    ];
    expect(journeyProblems(bad)).toEqual(['step id "x" is used twice', 'step "x" has no explainer', 'phase "B" has no steps']);
  });
});

describe("where the case is in the journey", () => {
  const ENROLLED: Step[] = [{ type: "REFERRAL_RECEIVED" }, { type: "INVITE" }, { type: "VERIFY_SMS" }, { type: "VERIFY_OTP" }, { type: "CONFIRM_CONSENT" }];
  const PA_APPROVED: Step[] = [...ENROLLED, { type: "COMPLETE_BI", result: "coverage_found" }, { type: "SUBMIT_PA" }, { type: "APPROVE_PA" }];

  it("starts at the prescription and moves through benefits investigation as BI and the PA run", () => {
    withFrozenClock(() => {
      expect(current([])).toEqual({ phase: "Point of prescription", step: "Prescription" });
      expect(current(ENROLLED)).toEqual({ phase: "Benefits investigation", step: "Coverage determination" });
      expect(current([...ENROLLED, { type: "COMPLETE_BI", result: "coverage_found" }])).toEqual({ phase: "Benefits investigation", step: "Prior authorization check" });
    });
  });

  it("stops on the PA decision once the provider has submitted, before the payer decides", () => {
    withFrozenClock(() => {
      const bi: Step[] = [...ENROLLED, { type: "COMPLETE_BI", result: "coverage_found" }];
      expect(current(bi)).toEqual({ phase: "Benefits investigation", step: "Prior authorization check" });
      expect(current([...bi, { type: "SUBMIT_PA" }])).toEqual({ phase: "Benefits investigation", step: "PA decision" });
      expect(current([...bi, { type: "SUBMIT_PA" }, { type: "APPROVE_PA" }])).toEqual({ phase: "Triage", step: "PA approval announced" });
      expect(current([...bi, { type: "SUBMIT_PA" }, { type: "DENY_PA" }])).toEqual({ phase: "Benefits investigation", step: "PA decision" });
    });
  });

  it("stops on the PA decision after submit for a case that entered through PrES", () => {
    withFrozenClock(() => {
      const actor = startFlow(FLOW, { choices: { entry: "pres" } });
      runSteps(actor, [{ type: "PRES_SUBMIT" }, { type: "INVITE" }, { type: "VERIFY_SMS" }, { type: "VERIFY_OTP" }, { type: "CONFIRM_CONSENT" }, { type: "COMPLETE_BI", result: "coverage_found" }, { type: "SUBMIT_PA" }]);
      const view = journeyAt(STANDARD_JOURNEY, ctx(actor).workflowData);
      expect(view.phases[view.phaseIndex].steps.find((s) => s.status === "current")?.label).toBe("PA decision");
    });
  });

  it("stays on the PA decision when the PA is denied, and does not announce a triage hand-off", () => {
    withFrozenClock(() => {
      expect(current([...ENROLLED, { type: "COMPLETE_BI", result: "coverage_found" }, { type: "SUBMIT_PA" }, { type: "DENY_PA" }])).toEqual({ phase: "Benefits investigation", step: "PA decision" });
    });
  });

  it("moves into triage when the PA is approved, then through the intake the patient answers", () => {
    withFrozenClock(() => {
      expect(current(PA_APPROVED)).toEqual({ phase: "Triage", step: "PA approval announced" });
      const announced: Step[] = [...PA_APPROVED, { type: "ANNOUNCE_PA_APPROVED" }];
      expect(current(announced)).toEqual({ phase: "Triage", step: "Additional medications" });
      expect(current([...announced, { type: "SUBMIT_ADDITIONAL_MEDICATIONS", medications: [] }])).toEqual({ phase: "Triage", step: "Allergies" });
    });
  });

  it("reaches the last phase once every earlier step is done, and marks all done at the end", () => {
    withFrozenClock(() => {
      const scenario = SCENARIOS.find((s) => s.name === "fax-standard-adherence")!;
      const data = at(scenario.steps);
      const view = journeyAt(STANDARD_JOURNEY, data);
      expect(view.phases.flatMap((p) => p.steps).every((s) => s.status === "done")).toBe(true);
      expect(view.phaseIndex).toBe(STANDARD_JOURNEY.length - 1);
    });
  });

  it("marks exactly one step current, and every step after it pending", () => {
    withFrozenClock(() => {
      const view = journeyAt(STANDARD_JOURNEY, at([...PA_APPROVED, { type: "ANNOUNCE_PA_APPROVED" }]));
      const statuses = view.phases.flatMap((p) => p.steps.map((s) => s.status));
      expect(statuses.filter((s) => s === "current")).toHaveLength(1);
      const first = statuses.indexOf("current");
      expect(statuses.slice(0, first).every((s) => s === "done")).toBe(true);
      expect(statuses.slice(first + 1).every((s) => s === "pending")).toBe(true);
    });
  });
});
