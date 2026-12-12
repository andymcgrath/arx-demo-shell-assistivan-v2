import { describe, expect, it } from "vitest";
import { ctx, startFlow, withFrozenClock } from "./harness";
import { SCENARIOS } from "./scenarios";

/**
 * The fork's Back button could not use UNDO: on its old parallel machine UNDO restored the data but left the active states
 * where they were, so an event that had already moved a region was dropped after the undo and the machine dead-ended. It
 * replayed from RESET instead (arx-demo-patient, "Back as RESET plus replay").
 *
 * This asks whether the same bug is on main. For every golden path, at every step: undo the step, send it again, and the
 * machine must take it and land on the same data. A machine whose UNDO leaves a region behind fails here.
 */
describe("undo, then do the same step again", () => {
  for (const scenario of SCENARIOS) {
    it(scenario.name, () => {
      withFrozenClock(() => {
        const actor = startFlow(scenario.flowType, scenario.choices ? { choices: scenario.choices } : {});
        const failures: string[] = [];
        for (const { type, ...payload } of scenario.steps) {
          const before = JSON.stringify(ctx(actor).workflowData);
          actor.send({ type, ...payload } as any);
          const after = JSON.stringify(ctx(actor).workflowData);
          if (after === before) continue; // the machine ignored it, or it changes nothing
          if (!actor.getSnapshot().can({ type: "UNDO" } as any)) continue; // a signal that is not undoable
          actor.send({ type: "UNDO" } as any);
          if (JSON.stringify(ctx(actor).workflowData) !== before) {
            failures.push(`${type}: undo did not restore the data`);
            continue;
          }
          actor.send({ type, ...payload } as any);
          if (JSON.stringify(ctx(actor).workflowData) !== after) failures.push(`${type}: after undo, the step did not land on the same data`);
        }
        actor.stop();
        expect(failures).toEqual([]);
      });
    });
  }
});
