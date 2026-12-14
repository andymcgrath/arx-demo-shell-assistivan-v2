import { useCallback } from "react";
import { getWorkflowActor } from "@/engine/actorSingleton";
import type { WorkflowData } from "@/engine/types";
import { journeyAt, type JourneyView } from "@/engine/workflow/journey";
import type { JourneyPhase } from "@/engine/workflow/types";
import { useDemoStore } from "@/store/demoStore";
import { usePaFormStore } from "@/store/paFormStore";
import { clearCaseSession } from "@/store/caseSession";
import { backLimit, countsAlongLadder, doneCount, fullLadder, replayLadder } from "./journeyReplay";

export { doneCount };

const dataOf = () => (getWorkflowActor().getSnapshot().context as { workflowData: WorkflowData }).workflowData;

/**
 * Moves a running case along its journey by replaying the scenario's stage ladder from a reset. The phase rail's icon jump
 * and its Back button use it. Both stop on a journey fact (the phase the case is in, or one step fewer done), so neither
 * needs a table of stages per phase. A reset bumps `resetNonce`, so the phone snaps to the right screen. The replay itself is
 * pure (shell/journeyReplay.ts), so a headless test runs the same code.
 */
export function useJourneyReplay(journey: JourneyPhase[]) {
  const resetDemo = useDemoStore((s) => s.resetDemo);
  const resetPaForm = usePaFormStore((s) => s.reset);

  /** Resets, then sends the ladder's events one at a time until `stop` says the case is where it should be. */
  const replay = useCallback(
    (stop: (view: JourneyView) => boolean, limit = Infinity) => {
      const before = dataOf();
      const events = fullLadder(before.flowType, before.choices);
      resetDemo();
      resetPaForm();
      const actor = getWorkflowActor();
      actor.send({ type: "RESET" });
      const sent = replayLadder(actor, dataOf, journey, events, stop, limit);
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
    // Dry run: the done count after each prefix of the ladder.
    const before = dataOf();
    resetDemo();
    resetPaForm();
    const actor = getWorkflowActor();
    actor.send({ type: "RESET" });
    const counts = countsAlongLadder(actor, dataOf, journey, fullLadder(before.flowType, before.choices));
    replay(() => false, backLimit(counts, current));
  }, [journey, replay, resetDemo, resetPaForm]);

  return { toPhase, back };
}
