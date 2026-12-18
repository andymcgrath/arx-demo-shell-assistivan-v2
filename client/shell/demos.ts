/**
 * Starting and restarting a demo. A demo is a flow plus the branch to take at each fork
 * (client/brand/schema.ts, BrandDemo). This is the one place that applies those choices to the machine.
 */
import { getWorkflowActor, switchWorkflow } from "@/engine/actorSingleton";
import { useDemoStore } from "@/store/demoStore";
import { findDemo } from "@/brand";
import type { BrandDemo } from "@/brand/schema";
import { recipeOverrideFor, setRecipeOverride } from "@/engine/workflow/recipeOverride";

const currentChoices = (): Record<string, string> => (getWorkflowActor().getSnapshot().context as any).workflowData?.choices ?? {};

/** True when the running machine already has every choice the demo asks for. */
function hasChoices(demo: BrandDemo): boolean {
  const current = currentChoices();
  return Object.entries(demo.choices ?? {}).every(([fork, exit]) => current[fork] === exit);
}

/**
 * Makes the running machine take the demo's branches. If the machine already has them, progress is kept.
 * If not, it restarts from the top with them. Reset keeps the current choices, so a demo with no `choices`
 * never needs a restart.
 */
export function applyDemoChoices(demo: BrandDemo, opts: { force?: boolean } = {}): void {
  if (!opts.force && (!demo.choices || hasChoices(demo))) return;
  useDemoStore.getState().resetDemo();
  getWorkflowActor().send({ type: "RESET", choices: demo.choices ?? {}, replaceChoices: true } as any);
}

/** Selects a demo: remembers it, switches to its flow, and applies its choices. */
export function startDemo(demo: BrandDemo): void {
  // A demo with its own blocks runs a different path on the same flow, so a change of blocks restarts the run.
  const blocksChanged = JSON.stringify(recipeOverrideFor(demo.flow) ?? null) !== JSON.stringify(demo.recipe ?? null);
  // A demo that picks no branches, after one on the same flow that did, must start over without the last demo's picks.
  const before = findDemo(useDemoStore.getState().demoId);
  const dropsPicks = !demo.choices && !!before?.choices && before.flow === demo.flow;
  setRecipeOverride(demo.flow, demo.recipe);
  useDemoStore.getState().selectDemo(demo);
  switchWorkflow(demo.flow);
  applyDemoChoices(demo, { force: blocksChanged || dropsPicks });
}
