import type { WorkflowData } from "@/engine/types";
import type { JourneyPhase, JourneyStep } from "./types";

/** Pure helpers over a workflow's journey metadata. No React and no store. */

export type JourneyStatus = "done" | "current" | "pending";

export interface PhaseView {
  name: string;
  note?: string;
  steps: (JourneyStep & { status: JourneyStatus })[];
}

export interface JourneyView {
  phases: PhaseView[];
  /** Index of the phase the case is in: the one holding the first step not done. The last phase when every step is done. */
  phaseIndex: number;
}

/** The steps that apply to this case, phase by phase. A step with a `when` that does not hold is left out, and so is a phase with no step left. */
export function applicablePhases(journey: JourneyPhase[], data: WorkflowData): JourneyPhase[] {
  return journey
    .map((phase) => ({ ...phase, steps: phase.steps.filter((step) => !step.when || step.when(data)) }))
    .filter((phase) => phase.steps.length > 0);
}

/** Each step's status for this data. The first step not done, across all phases, is current. The steps after it are pending. */
export function journeyAt(full: JourneyPhase[], data: WorkflowData): JourneyView {
  const journey = applicablePhases(full, data);
  let open = false;
  let phaseIndex = -1;
  const phases = journey.map((phase, p) => ({
    name: phase.name,
    note: phase.note,
    steps: phase.steps.map((step) => {
      const done = step.done(data);
      let status: JourneyStatus = done ? "done" : "pending";
      if (!done && !open) {
        open = true;
        phaseIndex = p;
        status = "current";
      }
      return { ...step, status };
    }),
  }));
  return { phases, phaseIndex: phaseIndex === -1 ? Math.max(0, journey.length - 1) : phaseIndex };
}

/** Problems that make a journey unsafe: a repeated step id, a step with no label or explainer, a phase with no steps. */
export function journeyProblems(journey: JourneyPhase[]): string[] {
  const problems: string[] = [];
  const ids = new Set<string>();
  for (const phase of journey) {
    if (phase.steps.length === 0) problems.push(`phase "${phase.name}" has no steps`);
    for (const step of phase.steps) {
      if (ids.has(step.id)) problems.push(`step id "${step.id}" is used twice`);
      ids.add(step.id);
      if (!step.label.trim()) problems.push(`step "${step.id}" has no label`);
      if (!step.explainer.trim()) problems.push(`step "${step.id}" has no explainer`);
    }
  }
  return problems;
}
