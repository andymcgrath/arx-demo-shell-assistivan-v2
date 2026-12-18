import { describe, expect, it } from "vitest";
import type { FlowType } from "@/engine/types";
import { createInitialWorkflowData } from "@/engine/workflow/baseData";
import { journeyAt } from "@/engine/workflow/journey";
import { WORKFLOW_DEFINITIONS, definitionFor, journeyFor } from "@/workflows/definitions";
import { DEMO_CHOICES, END_STATES, SCENARIOS } from "./scenarios";
import { withFrozenClock } from "./harness";
import { railProblems, walkRail } from "./railWalk";
import fs from "node:fs";
import path from "node:path";

/**
 * The rail test. Every scenario of every workflow that tells a journey (a `journey` on its definition or its scenario) is played with Next and
 * Skip, the way a client drives the patient view, and the rail must stay honest:
 *  1. each Next or Skip moves "you are here" forward by exactly one step,
 *  2. no step shows done before its marker,
 *  3. the last step is reached, or the scenario's named end state (denied) holds the highlight where the story stops,
 *  4. Back from any step lands on the step before it.
 * A workflow that gains a `journey` is covered with no edit here. Every brand demo on such a flow is played too.
 */

/** Where a scenario that stops short holds the highlight, by its named end state. */
const HOLDS_AT: Record<string, string> = { pa_denied: "pa_outcome" };

/** Next offers the approval path. A scenario that ends in a denial plays its own last events once the PA is submitted. */
const tailOf = (scenario: { endsAt: string; steps: { type: string }[] }) =>
  scenario.endsAt === "pa_denied" ? { after: (d: any) => d.paStatus === "submitted", events: scenario.steps.slice(scenario.steps.findIndex((s) => s.type === "SUBMIT_PA") + 1) } : undefined;

/**
 * Steps that are done from the first moment because no event or field marks them (the care that happens in the clinic, before
 * the program is involved). They are never "you are here". An entry that stops being always-done fails the test.
 */
const ALWAYS_DONE: Record<string, string[]> = { Fax_QS_PA_Approved: ["diagnosis", "treatment_plan"] };

/**
 * Steps that finish on the same event as the step before them, because the workflow has no event or field of its own for them.
 * Each is a finding to report. An entry that no longer collides fails the test, so the list only shrinks.
 */
const SHARED_MARKER: Record<string, Record<string, string>> = {
  Fax_QS_PA_Approved: { enrolled: "Consent is what enrolls the patient: CONFIRM_CONSENT sets consentStatus, enrollmentAcknowledged and starts BI in one event" },
};
const sharedOf = (flow: string) => Object.keys(SHARED_MARKER[flow] ?? {});

const journeyFlows = WORKFLOW_DEFINITIONS.flatMap((d) => Object.keys(d.scenarios).map((flow) => ({ def: d, flow: flow as any as FlowType }))).filter((f) => journeyFor(f.flow));

const demos = (() => {
  const seen = new Map<string, { flow: string; choices: Record<string, string>; recipe?: any; ids: string[] }>();
  const root = path.resolve(__dirname, "../../../brands");
  for (const slug of fs.readdirSync(root)) {
    const file = path.join(root, slug, "brand.json");
    if (!fs.existsSync(file)) continue;
    for (const d of JSON.parse(fs.readFileSync(file, "utf8")).demos ?? []) {
      if (!journeyFlows.some((f) => f.flow === d.flow)) continue;
      const key = `${d.flow}|${JSON.stringify(Object.entries(d.choices ?? {}).sort())}|${JSON.stringify(d.recipe ?? null)}`;
      const hit = seen.get(key) ?? { flow: d.flow, choices: d.choices ?? {}, recipe: d.recipe, ids: [] as string[] };
      hit.ids.push(`${slug}/${d.id}`);
      seen.set(key, hit);
    }
  }
  return [...seen.values()];
})();

const alwaysDone = (flow: string) => ALWAYS_DONE[flow] ?? [];

describe("rail test: the known gaps only shrink", () => {
  for (const [flow, steps] of Object.entries(SHARED_MARKER)) {
    for (const id of Object.keys(steps)) {
      it(`${flow}:${id} still shares its marker with the step before it`, () => {
        withFrozenClock(() => {
          const run = walkRail(flow as FlowType, { checkBack: false });
          // It is never "you are here": when the step before finishes, this one is already done.
          expect(run.presses.some((p) => p.stepId === id)).toBe(false);
          const all = run.steps.map((s) => s.id);
          const jumped = run.presses.some((p, i) => all.indexOf(p.stepId) - all.indexOf(i ? run.presses[i - 1].stepId : all[run.start]) > 1 && all.indexOf(p.stepId) > all.indexOf(id) && all.indexOf(id) > all.indexOf(i ? run.presses[i - 1].stepId : all[run.start]));
          expect(jumped, `${flow}:${id} now has a marker of its own. Delete it from SHARED_MARKER.`).toBe(true);
        });
      });
    }
  }
});

describe("rail test: every journey is honest", () => {
  it("covers at least one workflow", () => {
    expect(journeyFlows.length).toBeGreaterThan(0);
  });

  for (const { flow } of journeyFlows) {
    it(`${flow}: only the steps listed as always done are done at the start`, () => {
      const data = createInitialWorkflowData(flow);
      const done = journeyFor(flow)!.flatMap((p) => p.steps).filter((s) => s.done(data)).map((s) => s.id);
      expect(done).toEqual(alwaysDone(flow));
    });
  }

  for (const scenario of SCENARIOS.filter((s) => journeyFor(s.flowType))) {
    it(`${scenario.name}: Next and Skip move the highlight one step at a time`, () => {
      withFrozenClock(() => {
        const run = walkRail(scenario.flowType, { choices: { ...scenario.choices, ...DEMO_CHOICES[scenario.name] }, tail: tailOf(scenario) });
        const holdsAt = HOLDS_AT[scenario.endsAt];
        expect(railProblems(run, { holdsAt, shared: sharedOf(scenario.flowType) })).toEqual([]);
        // The scenario's own end state holds where the walk stopped.
        // Skip answers the intake with the ladder's sample, so for that story the steps were taken is what counts.
        const ended = scenario.endsAt === "triage_intake_answered" ? !!run.data.additionalMedicationsReviewed && !!run.data.allergiesReviewed && !!run.data.pharmacistConsultAnswered : END_STATES[scenario.endsAt](run.data);
        if (!holdsAt) expect(ended).toBe(true);
        else expect(journeyAt(journeyFor(scenario.flowType)!, run.data).phases.flatMap((p) => p.steps).find((s) => s.status === "current")?.id).toBe(holdsAt);
      });
    });
  }

  for (const demo of demos) {
    it(`brand demo ${demo.flow} ${JSON.stringify(demo.choices)}${demo.recipe ? " with its own recipe" : ""} (${demo.ids.length} brands): the rail stays honest`, () => {
      withFrozenClock(() => {
        const run = walkRail(demo.flow as any, { choices: demo.choices, recipe: demo.recipe });
        expect(railProblems(run, { shared: sharedOf(demo.flow) })).toEqual([]);
      });
    });
  }
});
