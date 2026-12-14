import type { WorkflowData } from "@/engine/types";
import { journeyAt, type JourneyView } from "@/engine/workflow/journey";
import type { JourneyPhase } from "@/engine/workflow/types";
import { jumpEvents, stageList } from "./stageJump";

/**
 * The pure half of the journey replay (shell/useJourneyReplay.ts): which events a replay sends, and where Back lands. No store and
 * no React, so the rail test runs the same code the Back button does.
 */

/** How many steps of the journey are done. */
export const doneCount = (view: JourneyView) => view.phases.reduce((n, p) => n + p.steps.filter((s) => s.status === "done").length, 0);

/** The events that play the scenario's whole ladder, in order, from a reset case. */
export function fullLadder(flowType: WorkflowData["flowType"], choices: Record<string, string> | undefined) {
  const stages = stageList(flowType, choices ?? {});
  return jumpEvents(flowType, stages[stages.length - 1]?.stage ?? 1, choices ?? {});
}

interface Replayable {
  send: (event: any) => void;
}

/**
 * Sends the ladder's events one at a time until `stop` says the case is where it should be, or `limit` events went. `read` gives
 * the case's data after each send.
 */
export function replayLadder(
  actor: Replayable,
  read: () => WorkflowData,
  journey: JourneyPhase[],
  events: { type: string }[],
  stop: (view: JourneyView) => boolean,
  limit = Infinity,
): number {
  let sent = 0;
  for (const event of events) {
    if (sent >= limit || stop(journeyAt(journey, read()))) break;
    actor.send(event);
    sent += 1;
  }
  return sent;
}

/**
 * How many ladder events Back replays: the most that leave fewer steps done than `current`. `counts[n]` is the done count after
 * n events of the ladder.
 */
export function backLimit(counts: number[], current: number): number {
  let behind = 0;
  counts.forEach((count, n) => {
    if (count < current) behind = n;
  });
  return behind;
}

/** The done count after each prefix of the ladder, on an actor that has just been reset. `counts[n]` is the count after n events. */
export function countsAlongLadder(actor: Replayable, read: () => WorkflowData, journey: JourneyPhase[], events: { type: string }[]): number[] {
  const counts: number[] = [];
  replayLadder(actor, read, journey, events, (view) => {
    counts.push(doneCount(view));
    return false;
  });
  counts.push(doneCount(journeyAt(journey, read())));
  return counts;
}
