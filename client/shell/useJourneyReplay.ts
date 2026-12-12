import { useCallback } from "react";
import { getWorkflowActor } from "@/engine/actorSingleton";
import type { WorkflowData } from "@/engine/types";
import { journeyAt, type JourneyView } from "@/engine/workflow/journey";
import type { JourneyPhase } from "@/engine/workflow/types";
import { useDemoStore } from "@/store/demoStore";
import { usePaFormStore } from "@/store/paFormStore";
import { clearCaseSession } from "@/store/caseSession";
import { jumpEvents, stageList } from "./stageJump";

/** How many steps of the journey are done. */
export const doneCount = (view: JourneyView) => view.phases.reduce((n, p) => n + p.steps.filter((s) => s.status === "done").length, 0);

const dataOf = () => (getWorkflowActor().getSnapshot().context as { workflowData: WorkflowData }).workflowData;

/**
 * Moves a running case along its journey by replaying the scenario's stage ladder from a reset. The phase rail's icon jump
 * and its Back button use it. Both stop on a journey fact (the phase the case is in, or one step fewer done), so neither
 * needs a table of stages per phase. A reset bumps `resetNonce`, so the phone snaps to the right screen.
 */
export function useJourneyReplay(journey: JourneyPhase[]) {
  const resetDemo = useDemoStore((s) => s.resetDemo);
  const resetPaForm = usePaFormStore((s) => s.reset);

  /** Resets, then sends the ladder's events one at a time until `stop` says the case is where it should be. */
  const replay = useCallback(
    (stop: (view: JourneyView) => boolean, limit = Infinity) => {
      const before = dataOf();
      const stages = stageList(before.flowType, before.choices ?? {});
      const events = jumpEvents(before.flowType, stages[stages.length - 1]?.stage ?? 1, before.choices ?? {});
      resetDemo();
      resetPaForm();
      const actor = getWorkflowActor();
      actor.send({ type: "RESET" });
      let sent = 0;
      for (const event of events) {
        if (sent >= limit || stop(journeyAt(journey, dataOf()))) break;
        actor.send(event as any);
        sent += 1;
      }
      clearCaseSession();
      return { sent, events };
    },
    [journey, resetDemo, resetPaForm],
  );

  /** Lands on the first moment the case is in `phaseIndex`. */
  const toPhase = useCallback((phaseIndex: number) => replay((view) => view.phaseIndex >= phaseIndex), [replay]);

  /** Lands one step behind where the case is. A step is one more thing done, whoever did it. */
  const back = useCallback(() => {
    const current = doneCount(journeyAt(journey, dataOf()));
    // Dry run: the done count after each prefix of the ladder (counts[n] is the count after n events).
    const counts: number[] = [];
    replay((view) => {
      counts.push(doneCount(view));
      return false;
    });
    counts.push(doneCount(journeyAt(journey, dataOf())));
    let behind = 0;
    counts.forEach((count, n) => {
      if (count < current) behind = n;
    });
    replay(() => false, behind);
  }, [journey, replay]);

  return { toPhase, back };
}
