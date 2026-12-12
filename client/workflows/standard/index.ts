import { createWorkflowMachine } from "@/engine/workflow/createWorkflowMachine";
import { STANDARD_FORKS } from "./forks";
import type { WorkflowDefinition } from "@/engine/workflow/types";
import { STANDARD_JOURNEY } from "./journey";
import { STANDARD_RULES } from "./rules";
import { STANDARD_PA_APPROVED } from "./scenarios";

/** Standard (fax): one machine, built by the shared factory. */
export const standardDefinition: WorkflowDefinition = {
  id: "standard",
  defaultFlowType: "Fax_QS_PA_Approved",
  rules: STANDARD_RULES,
  forks: STANDARD_FORKS,
  scenarios: { Fax_QS_PA_Approved: STANDARD_PA_APPROVED },
  journey: STANDARD_JOURNEY,
};

export const standardMachine = createWorkflowMachine(standardDefinition);
