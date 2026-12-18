import { describe, expect, it } from "vitest";
import type { FlowType } from "@/engine/types";
import { WORKFLOW_DEFINITIONS } from "@/workflows/definitions";
import { jumpEvents, stageList } from "@/shell/stageJump";
import { runSteps, startFlow, withFrozenClock } from "./harness";

/**
 * One dispatch picks the ladder for every scenario (shell/stageJump.ts). A ladder lives in the module that owns its labels,
 * so a scenario that falls into the wrong one (the Fax ladder for an HCP enrollment, as the jump menu once did) shows up
 * here for any scenario, not only the ones another test names. Each scenario's last stage must be reachable: every event
 * the ladder sends is accepted by the machine, and the list has a label for every stage the ladder can reach.
 */
const FLOWS = WORKFLOW_DEFINITIONS.flatMap((d) => Object.values(d.scenarios).map((s) => s!.flowType));

describe("the stage-jump dispatch covers every scenario", () => {
  for (const flowType of FLOWS) {
    it(`${flowType}: the last stage lands with no ignored event`, () => {
      withFrozenClock(() => {
        const stages = stageList(flowType as FlowType, undefined);
        expect(stages.length, "has a jump list").toBeGreaterThan(1);
        expect(stages.map((s) => s.stage)).toEqual(stages.map((_, i) => i + 1));
        const last = stages[stages.length - 1].stage;
        const actor = startFlow(flowType as FlowType);
        const ignored = runSteps(actor, jumpEvents(flowType as FlowType, last, undefined) as any)
          .filter((r) => !r.accepted)
          .map((r) => r.event);
        actor.stop();
        expect(ignored).toEqual([]);
      });
    });
  }
});
