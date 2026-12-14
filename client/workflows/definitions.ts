import type { FlowType } from "@/engine/types";
import type { JourneyPhase, WorkflowDefinition } from "@/engine/workflow/types";
import { coassistDefinition } from "./coassist";
import { iassistDefinition } from "./iassist";
import { papDefinition } from "./pap";
import { standardDefinition } from "./standard";

/** Every workflow definition, the same objects the machines are built from. */
export const WORKFLOW_DEFINITIONS: WorkflowDefinition[] = [coassistDefinition, iassistDefinition, standardDefinition, papDefinition];

/** The definition that runs a flow. UI and tools read rules and scenarios through this, never `flowType ===`. */
export function definitionFor(flowType: FlowType): WorkflowDefinition | undefined {
  return WORKFLOW_DEFINITIONS.find((d) => d.scenarios[flowType]);
}

/**
 * The journey a flow tells, for the patient view's phase rail and "behind the scenes" panel. A scenario's own journey wins over
 * its workflow's. Undefined when neither has one: the flow keeps the stage rail.
 */
export function journeyFor(flowType: FlowType): JourneyPhase[] | undefined {
  const def = definitionFor(flowType);
  return def?.scenarios[flowType]?.journey ?? def?.journey;
}
