/**
 * guidedNav.ts: what the patient view's Next button does, so a client driving the demo alone knows what to do.
 *
 * The next stage's ladder says what moves the case there. If one of those events is something the Trigger rows offer
 * (an agent opens a stage, another app sends an event), Next sends it. If the next thing is the patient's own tap, Next
 * waits and says which screen to use on the phone. Pure: rows and data in, a decision out.
 */
import type { FlowType, WorkflowData } from "@/engine/types";
import { derivePatientRoute } from "@/engine/WorkflowEngine";
import { allowsNow, isFireable, outcomeOf, scenarioOf, sourcePortal, rulesFor, type TriggerRow } from "@/engine/workflow/triggers";
import { journeyAt } from "@/engine/workflow/journey";
import type { JourneyPhase } from "@/engine/workflow/types";
import { definitionFor } from "@/workflows/definitions";
import { screenMapFor } from "@/workflows/screenMaps";
import type { LadderEvent } from "./coassistLadders";
import { jumpEvents, stageList } from "./stageJump";
import { doneCount } from "./journeyReplay";
import { firstUnfinishedStage, isFinished, PROGRESS_NAMES, progress } from "./stageAt";

/**
 * The events Skip would send for the patient, in order: the patient's own steps in the current stage that the case has not taken
 * yet. With a journey, only up to the event that finishes the step the rail is on, so one Skip is one step. Empty when there is nothing safe to send, and `blocked` says why.
 */
export interface SkipPlan {
  events: LadderEvent[];
  blocked?: string;
}

export type NextStep =
  /** Send this row. */
  | { kind: "fire"; row: TriggerRow }
  /** The patient does the next thing, on the phone. `skip` is what the presenter can do in the patient's place. */
  | { kind: "patient"; hint: string; skip: SkipPlan }
  /** The machine does the next thing on its own, after its delay. */
  | { kind: "wait"; row: TriggerRow; hint: string }
  /** The last stage is where the case is. */
  | { kind: "done" };

/** The events a stage adds to the one before it, in ladder order. Ladders build on the stage before. */
function addedLadder(flowType: FlowType, stage: number, choices: Record<string, string> | undefined) {
  const before = stage > 1 ? jumpEvents(flowType, stage - 1, choices).length : 0;
  return jumpEvents(flowType, stage, choices).slice(before);
}

/** The events of the stages before `stage`, in ladder order. */
function earlierLadder(flowType: FlowType, stage: number, choices: Record<string, string> | undefined) {
  return stage > 1 ? jumpEvents(flowType, stage - 1, choices) : [];
}

/**
 * True when a patient step comes before `index` in the stage's ladder and the workflow would take it now. The patient has not
 * done it, so Next waits for them on the phone and does not run the back-office step that follows it. Without this, Next would
 * pick the pharmacy before the patient answered the intake the ladder puts first.
 */
function patientTurnBefore(flowType: FlowType, data: WorkflowData, ladder: { type: string; [k: string]: unknown }[], index: number): boolean {
  const def = definitionFor(flowType);
  const scenario = def && scenarioOf(def, flowType);
  if (!def || !scenario) return false;
  const rules = rulesFor(def, scenario);
  return ladder.slice(0, index).some((e) => {
    const rule = rules.find((r) => r.on === e.type);
    return !!rule && sourcePortal(rule) === "patient" && allowsNow(def, data, e);
  });
}

/**
 * What Skip sends: walk the stage's ladder in order, on a copy of the data. A patient step the workflow would take now, and that
 * changes something, goes in the list, and the copy moves on as that step would move it. A step the case already took, or one the
 * workflow does not take, is passed over. A back-office step still to do ends the list: that is the stage boundary, and Next sends
 * it. Each event is a real machine event with the ladder's own sample payload, so a precondition that does not hold keeps it out.
 */
function skipPlan(flowType: FlowType, data: WorkflowData, earlier: LadderEvent[], ladder: LadderEvent[], journey?: JourneyPhase[]): SkipPlan {
  const def = definitionFor(flowType);
  if (!def) return { events: [], blocked: "this workflow has no definition" };
  const events: LadderEvent[] = [];
  let sim = data;
  let held: string | undefined;
  // With a journey, Skip moves the rail one step: it stops after the patient event that finishes the step the case is on.
  const base = journey ? doneCount(journeyAt(journey, data)) : 0;
  // The stages before this one come first: a web case starts with the patient's own submit in stage 1, which no stage adds.
  // Only the patient's steps count there. Back-office steps of the stages before are Next's to have sent already.
  for (const e of [...earlier, ...ladder]) {
    const outcome = outcomeOf(def, sim, e);
    if (e.portal !== "patient") {
      if (ladder.includes(e) && outcome.allowed && outcome.changes) {
        held = e.type;
        break;
      }
      continue;
    }
    if (!outcome.allowed || !outcome.changes) continue;
    events.push(e);
    sim = { ...sim, ...outcome.patch };
    if (journey && doneCount(journeyAt(journey, sim)) > base) break;
  }
  if (events.length) return { events };
  if (held) return { events, blocked: `${held} comes first and is a back-office step, and Next has no row for it` };
  return { events, blocked: ladder.length ? "no patient step in this stage is open to the workflow now" : "this stage has no patient step" };
}

/** The label of the screen the patient is on, from the workflow's screen list. Undefined when it has none. */
function screenLabel(flowType: FlowType, data: WorkflowData, route: string): string | undefined {
  return screenMapFor(flowType)?.screens.find((s) => s.path === route)?.label;
}

export function nextStep(flowType: FlowType, data: WorkflowData, rows: TriggerRow[], route = derivePatientRoute({ workflowData: data } as any), journey?: JourneyPhase[]): NextStep {
  const choices = data.choices;
  // The first stage with work left. Working in the ladder's order is what keeps the story right: the patient consents
  // before the PA is decided, because that is how every ladder (and the presenter's jump menu) plays it.
  const todo = firstUnfinishedStage(flowType, choices, data);
  const onLast = todo === null || todo >= stageList(flowType, choices).length;
  const ladder = todo === null ? [] : addedLadder(flowType, todo, choices);
  const wanted = ladder.map((e) => e.type);
  // A step that moves the case on: an agent step always does, a manual step does when it sets a field that is further along.
  // A claim can be filed again and again. Filing another is not moving on.
  const have = progress(data);
  const advances = (row: TriggerRow) =>
    row.kind === "agent" ||
    (!!row.patch && progress({ ...data, ...row.patch }).some((n, i) => n > have[i] && PROGRESS_NAMES[i] !== "copayClaims"));
  const position = (row: TriggerRow): number => {
    const names = [row.event, row.reveals?.event, ...(row.starts ?? [])].filter((n): n is string => !!n);
    const hits = names.map((n) => wanted.indexOf(n)).filter((i) => i >= 0);
    return hits.length ? Math.min(...hits) : Infinity;
  };
  const picked = rows
    .filter(isFireable)
    .map((r) => ({ r, at: position(r) }))
    .filter((x) => x.at !== Infinity)
    .sort((a, b) => a.at - b.at)[0];
  const row = picked?.r;
  const waitsForPatient = !!picked && patientTurnBefore(flowType, data, ladder, picked.at);
  if (row && !waitsForPatient) return { kind: "fire", row };

  // The list can end before the story does (a transfer, then the fulfilment steps). On the last stage, send what still moves the case on.
  if (onLast) {
    // A patient step the stage's ladder still has (the infusion date) comes first: the order does not move on without it.
    const rest = rows.filter(isFireable).find(advances);
    if (rest && !(todo !== null && patientTurnBefore(flowType, data, ladder, ladder.length))) return { kind: "fire", row: rest };
  }
  if (isFinished(flowType, choices, data)) {
    // Nothing left to press, but the machine has a step lined up (the pharmacy fills the order after its delay). Say so, not "done".
    const coming = rows.find((r) => r.kind === "system");
    return coming ? { kind: "wait", row: coming, hint: `Working on it: ${coming.label}` } : { kind: "done" };
  }

  const label = screenLabel(flowType, data, route);
  return { kind: "patient", hint: label ? `Continue on the phone: ${label}` : "Continue on the phone", skip: skipPlan(flowType, data, todo === null ? [] : earlierLadder(flowType, todo, choices), ladder, journey) };
}
