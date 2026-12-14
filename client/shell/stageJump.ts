/**
 * stageJump.ts: which ladder runs a scenario. One dispatch, so the header's jump menu and the patient view's phase rail
 * read the same list and the same replay, and cannot disagree. A ladder module (`*Ladders.ts`) owns its labels and its
 * events together, pinned by `engine/__tests__/stageLadders.test.ts`. This file only picks the module, from the
 * scenario's facts and its `bi` fork, never from a flow name. Pure: no store, no actor, no React.
 */
import type { FlowType } from "@/engine/types";
import { forkStageList } from "@/engine/workflow/forks";
import { biForkFor } from "@/workflows/coassist/forks";
import { scenarioFacts } from "@/workflows/scenarioFacts";
import { withRecipeOverride } from "@/engine/workflow/recipeOverride";
import { hasCapture } from "@/workflows/coassist/modules/enrollment";
import { definitionFor } from "@/workflows/definitions";
import { scenarioHasModule } from "@/workflows/scenarios";
import { buyAndBillStageEvents, BUY_AND_BILL_STAGE_LABELS, freeDrugStageEvents, FREE_DRUG_STAGE_LABELS, isBuyAndBillScenario, isFreeDrugScenario } from "./buyAndBillLadders";
import { bridgeLabels, COA_LABELS, coassistStageEvents, isBridgeDenial, HCP_ENROLL_LABELS, WEB_LABELS, type CoassistLadderFlow, type LadderEvent } from "./coassistLadders";
import { FAX_PAP_LABELS, faxStageEvents, STANDARD_LABELS } from "./faxLadders";
import { IASSIST_LABELS, IASSIST_PAP_LABELS, iassistStageEvents, type IassistLadderFlow } from "./iassistLadders";
import { isTransferScenario, transferStageEvents, TRANSFER_STAGE_LABELS } from "./transferLadders";

export interface JumpStage {
  /** 1-based. Stage 1 sends nothing. */
  stage: number;
  label: string;
}

type Choices = Record<string, string> | undefined;

const numbered = (labels: string[]): JumpStage[] => labels.map((label, i) => ({ stage: i + 1, label }));






/** The stages to show for a scenario. A scenario with `bi` rungs follows the selected branch. */
export function stageList(flowType: FlowType, choices: Choices): JumpStage[] {
  const facts = scenarioFacts(flowType);
  if (facts.isNoPaIntake) return numbered(FAX_PAP_LABELS);
  if (facts.isIassistAppeal) return numbered(IASSIST_PAP_LABELS);
  if (isBuyAndBillScenario(flowType)) return numbered(BUY_AND_BILL_STAGE_LABELS);
  if (isFreeDrugScenario(flowType)) return numbered(FREE_DRUG_STAGE_LABELS);
  if (isTransferScenario(flowType)) return numbered(TRANSFER_STAGE_LABELS);
  if (facts.isIassistSource) return numbered(IASSIST_LABELS);
  if (facts.isHcpEnrollment) return numbered(HCP_ENROLL_LABELS);
  // The list comes from the BI fork, so it follows the selected branch (workflows/coassist/forks.ts).
  const bi = biForkFor(flowType, choices ?? {});
  if (bi.stagesBefore || scenarioHasModule(flowType, "pap_transfer") || facts.isCoverageScenario) {
    return forkStageList(bi, { choices: choices ?? {} }).map(({ stage, label }) => ({ stage, label }));
  }
  if (isBridgeDenial(flowType as CoassistLadderFlow, choices ?? {})) return numbered(bridgeLabels(choices));
  if (facts.isWebSource) return numbered(WEB_LABELS);
  return numbered(facts.isCoassistSource ? COA_LABELS : STANDARD_LABELS);
}

/**
 * The events to send, in order, to land a RESET machine on `stage`. The caller sends RESET first. RESET keeps the
 * current fork choices, so the jump lands on the selected branch.
 */
export function jumpEvents(flowType: FlowType, stage: number, choices: Choices): LadderEvent[] {
  return withCapture(flowType, ladderEvents(flowType, stage, choices));
}

/** The running demo's recipe is not in a ladder. When it asks for the signature and the insurance upload, consent needs them first. */
function withCapture(flowType: FlowType, events: LadderEvent[]): LadderEvent[] {
  const scenario = definitionFor(flowType)?.scenarios[flowType];
  if (!scenario || !hasCapture(withRecipeOverride(scenario))) return events;
  return events.flatMap((e) =>
    e.type === "CONFIRM_CONSENT" ? [{ type: "CAPTURE_SIGNATURE", portal: "patient" }, { type: "UPLOAD_INSURANCE", portal: "patient" }, e] : [e],
  );
}

function ladderEvents(flowType: FlowType, stage: number, choices: Choices): LadderEvent[] {
  const facts = scenarioFacts(flowType);
  // Buy and Bill: the HCP runs eMedBV and enrolls copay before the referral, so it has its own ladder.
  if (isBuyAndBillScenario(flowType)) return buyAndBillStageEvents(stage);
  // Free drug (PAP): eMedBV finds no coverage, so it has its own ladder too.
  if (isFreeDrugScenario(flowType)) return freeDrugStageEvents(stage);
  // A scenario whose recipe ends in the Triage transfer exit: one ladder, whatever the source.
  if (isTransferScenario(flowType)) return transferStageEvents(stage);
  // iAssist flows (iAssist_PA_Approved and the iAssist_PAP appeal).
  if (facts.isIassistAppeal || facts.isIassistSource) return iassistStageEvents(flowType as IassistLadderFlow, stage);
  // Every CoAssist or web-source scenario: the ladder reads the enrollment variant, the PA variant, and the `bi` rungs.
  if (facts.isCoassistSource || facts.isWebSource) return coassistStageEvents(flowType as CoassistLadderFlow, stage, choices);
  // Standard (Fax_QS_PA_Approved) and PAP (Fax_PAP_Audit, PrES_PAP).
  return faxStageEvents(facts.isNoPaIntake ? "pap" : "standard", stage, choices);
}
