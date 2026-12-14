import { applicablePhases, journeyAt } from "@/engine/workflow/journey";
import type { JourneyPhase } from "@/engine/workflow/types";
import type { FlowType, WorkflowData } from "@/engine/types";
import { eventFor, triggerRows } from "@/engine/workflow/triggers";
import { nextStep } from "@/shell/guidedNav";
import { backLimit, countsAlongLadder, doneCount, fullLadder, replayLadder } from "@/shell/journeyReplay";
import { defaultPayload } from "@/shell/triggerPayloads";
import { definitionFor, journeyFor } from "@/workflows/definitions";
import { stageMapFor } from "@/workflows/stageMaps";
import { setRecipeOverride, type DemoRecipe } from "@/engine/workflow/recipeOverride";
import { SimulatedClock, ctx, startFlow } from "./harness";

/**
 * Drives a case along its journey the way the patient view's Next and Skip do, and records where "you are here" sits after each
 * press. Headless: the same `nextStep`, trigger rows and ladders the buttons use, on a real machine with a simulated clock.
 */

export interface RailPress {
  /** "Next: EVENT", "Skip: A+B", or "Wait". */
  press: string;
  /** Flat index of the current step after the press, among the steps that apply then. The step count when every step is done. */
  at: number;
  /** How many steps the highlight moved, counted among the steps that apply after the press (a step may join the rail at a pick). */
  delta: number;
  /** The current step's id, or "end" when every step is done. */
  stepId: string;
  /** Flat indexes of steps judged done out of order (a step after the current one that is done). */
  early: string[];
}

export interface RailRun {
  steps: { id: string; label: string }[];
  start: number;
  presses: RailPress[];
  /** Why the walk stopped short, or undefined when Next said done or the end state held. */
  stuck?: string;
  /** Back checks: from each press, where Back lands. */
  backs: { from: string; landed: string; wanted: string }[];
  /** The final data. */
  data: WorkflowData;
}

const flat = (journey: JourneyPhase[]) => journey.flatMap((p) => p.steps);
/** The steps that apply to the running case, in order. */
const stepsFor = (journey: JourneyPhase[], d: WorkflowData) => flat(applicablePhases(journey, d));
const indexOf = (journey: JourneyPhase[], d: WorkflowData) => {
  const i = stepsFor(journey, d).findIndex((s) => !s.done(d));
  return i === -1 ? stepsFor(journey, d).length : i;
};
const earlyOf = (journey: JourneyPhase[], d: WorkflowData, at: number) =>
  stepsFor(journey, d)
    .slice(at + 1)
    .filter((s) => s.done(d))
    .map((s) => s.id);

export function walkRail(
  flowType: FlowType,
  options: { choices?: Record<string, string>; recipe?: DemoRecipe; stopWhen?: (d: WorkflowData) => boolean; checkBack?: boolean; tail?: { after: (d: WorkflowData) => boolean; events: { type: string; [k: string]: unknown }[] } } = {},
): RailRun {
  // A demo can run its own blocks on the scenario (BrandDemo.recipe). It is set for the walk and cleared at the end.
  setRecipeOverride(flowType, options.recipe);
  const def = definitionFor(flowType)!;
  const journey = journeyFor(flowType)!;
  const clock = new SimulatedClock();
  const actor = startFlow(flowType, { clock, ...(options.choices ? { choices: options.choices } : {}) });
  const stages = stageMapFor(flowType);
  const data = () => ctx(actor).workflowData;
  const rows = () => triggerRows(def, data(), stages, defaultPayload);
  const presses: RailPress[] = [];
  const backs: RailRun["backs"] = [];
  const steps = stepsFor(journey, data());
  const start = indexOf(journey, data());
  let prevId = steps[start]?.id ?? "end";
  const record = (press: string) => {
    const list = stepsFor(journey, data());
    const at = indexOf(journey, data());
    const was = list.findIndex((s) => s.id === prevId);
    const delta = prevId === "end" ? 0 : was === -1 ? -99 : at - was;
    const stepId = list[at]?.id ?? "end";
    presses.push({ press, at, delta, stepId, early: earlyOf(journey, data(), at) });
    prevId = stepId;
    if (options.checkBack !== false && at > start) {
      // Back replays the ladder on a fresh case and stops one step behind. It must land on the step before this one.
      const here = data();
      const fresh = startFlow(flowType, { ...(here.choices ? { choices: here.choices } : {}) });
      const read = () => ctx(fresh).workflowData;
      const events = fullLadder(flowType, here.choices);
      const counts = countsAlongLadder(fresh, read, journey, events);
      const limit = backLimit(counts, doneCount(journeyAt(journey, here)));
      const again = startFlow(flowType, { ...(here.choices ? { choices: here.choices } : {}) });
      replayLadder(again, () => ctx(again).workflowData, journey, events, () => false, limit);
      const landedAt = indexOf(journey, ctx(again).workflowData);
      fresh.stop();
      again.stop();
      const replayed = stepsFor(journey, ctx(again).workflowData);
      backs.push({ from: list[at]?.id ?? "end", landed: replayed[landedAt]?.id ?? "end", wanted: list[at - 1]?.id ?? "start" });
    }
  };
  /**
   * Time passes after a press, the way it does while the presenter talks. A system step (the appeal filing, the Bridge text, the
   * second shipment) fires on its own timer, and each one that changes the case is its own "Wait" on the rail.
   */
  const settle = () => {
    for (let t = 0; t < 20; t++) {
      const before = JSON.stringify(data());
      clock.increment(250);
      if (JSON.stringify(data()) !== before) record("Wait");
    }
  };
  const finish = (stuck?: string): RailRun => {
    const out = { steps: steps.map(({ id, label }) => ({ id, label })), start, presses, stuck, backs, data: data() };
    actor.stop();
    setRecipeOverride(flowType, undefined);
    return out;
  };

  for (let guard = 0; guard < 150; guard++) {
    if (options.stopWhen?.(data())) return finish();
    if (options.tail?.after(data())) {
      // The scenario's own ending, which Next does not offer (a denial): each event is one press.
      for (const e of options.tail.events) {
        actor.send(e as any);
        record(`Event: ${e.type}`);
      }
      return finish();
    }
    const next = nextStep(flowType, data(), rows(), undefined, journey);
    if (next.kind === "fire") {
      const row = next.row;
      actor.send(eventFor({ ...row, payload: { ...row.payload, ...defaultPayload(row.event, data()) } }) as any);
      if (row.kind === "agent") {
        // The agent step is held open while the machine decides after its delay, then the stage is left (the rail does both).
        clock.increment((row.reveals?.afterMs ?? 0) + 1);
        actor.send({ type: "LEAVE_STAGE", portal: "crm", stage: row.stage } as any);
      }
      record(`Next: ${row.event}`);
      settle();
      continue;
    }
    if (next.kind === "wait") {
      const before = JSON.stringify(data());
      clock.increment((next.row.reveals?.afterMs ?? 0) + 1);
      if (JSON.stringify(data()) === before) return finish(`Next waits for ${next.row.event} and it never ran`);
      record("Wait");
      continue;
    }
    if (next.kind === "done") return finish();
    if (next.skip.blocked) {
      const quiet = JSON.stringify(data());
      clock.increment(30_000);
      if (JSON.stringify(data()) !== quiet) {
        record("Wait");
        continue;
      }
      return finish(`Skip has nothing to send at "${next.hint}": ${next.skip.blocked}`);
    }
    for (const e of next.skip.events) {
      if (!actor.getSnapshot().can(e as any)) return finish(`Skip sends ${e.type} and the machine refuses it`);
      actor.send(e as any);
    }
    record(`Skip: ${next.skip.events.map((e) => e.type).join("+")}`);
    settle();
  }
  return finish("did not finish");
}

/**
 * What is wrong with a run, one line per problem. Empty when the rail is honest:
 * 1. each press moves "you are here" forward by exactly one step,
 * 2. no later step is done before the current one (a marker out of order),
 * 3. the walk ends on the last step, or holds on `holdsAt` when the scenario stops short,
 * 4. Back from each step lands on the step before it.
 */
export function railProblems(run: RailRun, opts: { holdsAt?: string; shared?: string[] } = {}): string[] {
  const out: string[] = [];
  const name = (i: number) => run.steps[i]?.id ?? "end";
  // A step with no marker of its own finishes with the step before it, so it is never "you are here". It is a known finding.
  const shared = new Set(opts.shared ?? []);
  const gap = (from: number, to: number) => run.steps.slice(from + 1, to).filter((s) => shared.has(s.id)).length;
  let at = run.start;
  for (const p of run.presses) {
    const delta = p.delta - gap(at, p.at);
    // A denial ends the story on the step it decides: the scenario's own closing event holds the highlight there.
    const holds = delta === 0 && p.press.startsWith("Event:") && p.stepId === opts.holdsAt;
    if (delta !== 1 && !holds) out.push(`"${p.press}" moved the highlight from ${name(at)} to ${p.stepId} (${delta} steps, wanted 1)`);
    if (p.early.filter((id) => !shared.has(id)).length) out.push(`after "${p.press}", ${p.early.filter((id) => !shared.has(id)).join(", ")} show done before the step they follow`);
    at = p.at;
  }
  if (run.stuck) out.push(`stuck: ${run.stuck}`);
  const last = run.presses[run.presses.length - 1]?.stepId ?? name(run.start);
  if (opts.holdsAt) {
    if (last !== opts.holdsAt) out.push(`the highlight ends on ${last}, wanted it held on ${opts.holdsAt}`);
  } else if (last !== "end") out.push(`the highlight ends on ${last}, wanted the last step done`);
  for (const b of run.backs) if (b.landed !== b.wanted && !(shared.has(b.wanted) && b.landed === run.steps[run.steps.findIndex((s) => s.id === b.wanted) - 1]?.id)) out.push(`Back from ${b.from} landed on ${b.landed}, wanted ${b.wanted}`);
  return out;
}
