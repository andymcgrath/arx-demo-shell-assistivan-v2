/**
 * coassistLadders.ts: the event lists behind the presenter's "jump to stage"
 * menu for the CoAssist flows (CoA_DTP, CoA_Copay, CoA_Coverage, CoA_Medical_Transfer, CoA_PAP).
 *
 * DemoShell's resetActorToStage RESETs the actor, then sends these events to
 * land on a stage. This module is pure (no store, no actor, no React) so the
 * same lists run in the headless tests (__tests__/stageLadders.test.ts). A
 * test that mirrored a copy of this code is how the Coverage "stage 7 never
 * advances" bug stayed hidden: it sent SHIP_RX without READY_RX.
 *
 * Stages: 2 enrolled and verified (BI is already running), 3 same as 2, 4 BI complete (and for
 * DTP/Copay, PA approved and re-verified), 5 pricing and delivery chosen,
 * 6 filling, 7 shipped, 8 delivered.
 *
 * DTP and Copay: pricing defaults to Retail, a quick jump rather than a
 * scenario picker. CoA_Coverage reads its stages from the BI fork
 * (workflows/coassist/forks.ts), so the list and the events follow the
 * selected branch. The branch's stage count differs: covered by both stops
 * at the provider transfer.
 */

import { biForkFor, ENROLL_AND_VERIFY } from "@/workflows/coassist/forks";
import { forkStageEvents } from "@/engine/workflow/forks";
import { isTransferScenario, transferStageEvents } from "./transferLadders";
import { withRecipeOverride } from "@/engine/workflow/recipeOverride";
import { definitionFor } from "@/workflows/definitions";
import { scenarioFacts } from "@/workflows/scenarioFacts";

export interface LadderEvent {
  type: string;
  portal: string;
  [key: string]: unknown;
}

const ev = (type: string, portal: string, extra: Record<string, unknown> = {}): LadderEvent => ({ type, portal, ...extra });

// CoA_DTP and CoA_Copay have their own list. It adds the "Cash Offer" rung the CRM has between Prior Authorization and Triage.
export const COA_LABELS = [
  "Referral Received",
  "Patient Enrolled",
  "Benefits Investigation",
  "Prior Authorization",
  "Cash Offer",
  "Triage to Pharmacy",
  "Rx Processing",
  "Rx Shipped",
  "Medication Delivered",
];

/** The HCP enrollment list: nothing is sent at stage 1, the case ends at the patient's consent. */
export const HCP_ENROLL_LABELS = ["Ready", "HCP Enrolls Patient", "Patient Taps the Text", "One-Time Code Verified", "Consent Confirmed"];

/** The web scenario's list (Copay): stage 3 sends nothing, and BI is back at stage 4 when the Gateway opens. */
export const WEB_LABELS = [
  "Web Page Open",
  "Patient Submits Rx",
  "Benefits Investigation",
  "Coverage Summary (Pricing Checked)",
  "Pricing Selected",
  "Rx Processing",
  "Rx Shipped",
  "Medication Delivered",
];

// One list, shared with the Coverage benefits-investigation fork's lead-in (workflows/coassist/forks.ts).
const IDENTITY: LadderEvent[] = ENROLL_AND_VERIFY;

/**
 * The `bi` exits the hand-built DTP and Copay ladder below can land on. It ignores `choices`, so it is right only for
 * these. stageLadders.test.ts fails when a recipe can pick another exit.
 */
export const HAND_BUILT_LADDER_EXITS = ["pharmacy_covered"];

/**
 * Every event to send, in order, to land a RESET actor on `stage`. Stage 1 is the reset itself.
 * CoA_Coverage reads its stages from the BI fork (workflows/coassist/forks.ts), so `choices` selects the branch.
 * Without `choices`, it takes the scenario's default branch.
 */
/** The flows with a CoAssist stage-jump ladder. */
export type CoassistLadderFlow = "CoA_DTP" | "CoA_Copay" | "CoA_Web_Copay" | "CoA_HCP_Enroll" | "CoA_Coverage" | "CoA_Medical_Transfer" | "CoA_PAP" | "CoA_APA_Specialty" | "CoA_APA_Assistance" | "CoA_Web_PAP" | "CoA_Web_HCP_Patient";

/**
 * The web scenario's rungs. The client page's submit starts BI. Stage 4 is the Gateway opened (BI back, PA approved), the
 * patient checking pricing (no PA text), and copay enrolled. Stage 5 picks Mail Order and sets the delivery. 6 to 8 are
 * fulfillment, as elsewhere.
 */
function webStageEvents(stage: number): LadderEvent[] {
  const out: LadderEvent[] = [];
  if (stage >= 2) out.push(ev("WEB_SUBMIT", "patient"));
  if (stage >= 4) {
    out.push(
      // Opening the Gateway releases BI. The decisions arrive on timers in the demo, so the ladder sends them.
      ev("VIEW_GATEWAY", "patient"),
      ev("COMPLETE_BI", "crm"),
      ev("APPROVE_PA", "crm"),
      ev("CHECK_PRICING", "patient"),
      ev("SELECT_SELF_PAY", "patient"),
    );
  }
  if (stage >= 5) {
    out.push(
      ev("SELECT_PRICING_OPTION", "patient", { option: "mail_order" }),
      ev("PATIENT_SETS_ADDRESS", "patient"),
      ev("PATIENT_SELECTS_SHIP_DATE", "patient"),
    );
  }
  if (stage >= 6) out.push(ev("FILL_RX", "crm"));
  if (stage >= 7) out.push(ev("READY_RX", "field"), ev("SHIP_RX", "crm"));
  if (stage >= 8) out.push(ev("DELIVER_RX", "crm"));
  return out;
}

/**
 * The HCP enrollment rungs. 2 is the HCP's submit (the patient is texted), 3 the patient taps the text, 4 the one-time code, 5 consent. The case ends there.
 */
function hcpStageEvents(stage: number): LadderEvent[] {
  const out: LadderEvent[] = [];
  if (stage >= 2) out.push(ev("HCP_ENROLL_SUBMIT", "patient"));
  if (stage >= 3) out.push(ev("VERIFY_SMS", "patient"));
  if (stage >= 4) out.push(ev("VERIFY_OTP", "patient"));
  if (stage >= 5) out.push(ev("CONFIRM_CONSENT", "patient"));
  return out;
}

/**
 * True when the `pa` fork picks the denied exit and the recipe's `cash_offer` block is the plain denial path (DTP and Copay,
 * variant `pa_denied`): the PA is denied, then the patient gets a cash offer. The Bridge has its own variant and its own ladder.
 */
function deniedToCashOffer(flowType: CoassistLadderFlow, choices: Record<string, string>): boolean {
  if (choices.pa !== "denied") return false;
  const scenario = definitionFor(flowType)?.scenarios[flowType];
  const recipe = scenario && withRecipeOverride(scenario).recipe;
  return !!recipe?.modules.some((m) => m.id === "cash_offer" && m.props?.variant === "pa_denied");
}

/**
 * The Bridge demo: the `pa` fork picks `denied` and the recipe's `cash_offer` block is the Bridge variant. A denied PA starts the
 * appeal and the free Bridge supply, and an approved appeal starts a second shipment from the commercial pharmacy.
 */
export function isBridgeDenial(flowType: CoassistLadderFlow, choices: Record<string, string>): boolean {
  if (choices.pa !== "denied") return false;
  const scenario = definitionFor(flowType)?.scenarios[flowType];
  const recipe = scenario && withRecipeOverride(scenario).recipe;
  return !!recipe?.modules.some((m) => m.id === "cash_offer" && m.props?.variant === "bridge");
}

/** The Bridge demo's rungs. The appeal's decision follows the `appeal` fork, so a denied appeal ends the list at stage 10. */
export function bridgeLabels(choices: Record<string, string> | undefined): string[] {
  const first = [
    "Referral Received",
    "Patient Enrolled",
    "Benefits Investigation",
    "Prior Authorization Denied",
    "Bridge Started",
    "Delivery Address & Date Set",
    "Rx Processing",
    "Rx Shipped",
    "Bridge Delivered",
    "Appeal Decided",
  ];
  return choices?.appeal === "denied" ? first : [...first, "Second Shipment Started", "Second Shipment Address & Date Set", "Second Shipment Processing", "Second Shipment Shipped", "Second Shipment Delivered"];
}

const BRIDGE_LEG: LadderEvent[][] = [
  [ev("PATIENT_SETS_ADDRESS", "patient"), ev("PATIENT_SELECTS_SHIP_DATE", "patient")],
  [ev("FILL_RX", "crm")],
  [ev("READY_RX", "field"), ev("SHIP_RX", "crm")],
  [ev("DELIVER_RX", "crm")],
];

/** Every event to land a RESET actor on `stage` of the Bridge demo. */
function bridgeStageEvents(stage: number, choices: Record<string, string>): LadderEvent[] {
  const rungs: LadderEvent[][] = [
    [],
    IDENTITY,
    [],
    // The Bridge demo's PA is by form: the prescriber opens the emailed link, verifies, and submits. The submission starts the PA.
    [
      ev("COMPLETE_BI", "crm"),
      ev("OPEN_PA_FORM_LINK", "provider"),
      ev("VERIFY_PRESCRIBER", "provider", { npi: "1234567890", pin: "4321" }),
      ev("SUBMIT_PA_FORM", "provider"),
      ev("DENY_PA", "provider"),
    ],
    // The denial starts the appeal and the Bridge text on timers. The patient verifies the text and takes the $0 copay.
    [ev("INITIATE_APPEAL", "crm"), ev("SEND_BRIDGE", "crm"), ev("VERIFY_BRIDGE_SMS", "patient"), ev("SELECT_SELF_PAY", "patient")],
    ...BRIDGE_LEG,
    [ev(choices.appeal === "denied" ? "DENY_APPEAL" : "APPROVE_APPEAL", "crm")],
    ...(choices.appeal === "denied" ? [] : [[ev("START_SECOND_LEG", "crm")], ...BRIDGE_LEG]),
  ];
  return rungs.slice(0, stage).flat();
}

export function coassistStageEvents(
  flowType: CoassistLadderFlow,
  stage: number,
  choices: Record<string, string> = {},
): LadderEvent[] {
  if (scenarioFacts(flowType).isHcpEnrollment) return hcpStageEvents(stage);
  // A web scenario with its own rungs after the `bi` fork (Web PAP) reads them from the fork. Web Copay keeps the hand-built ones.
  if (scenarioFacts(flowType).isWebSource && !biForkFor(flowType, choices).stagesBefore) return webStageEvents(stage);
  if (isTransferScenario(flowType)) return transferStageEvents(stage);
  // A scenario with its own rungs after the `bi` fork reads them from the fork.
  const biFork = biForkFor(flowType, choices);
  if (biFork.stagesBefore) return forkStageEvents(biFork, { choices }, stage);

  if (isBridgeDenial(flowType, choices)) return bridgeStageEvents(stage, choices);

  const out: LadderEvent[] = [];
  const upTo = (n: number) => stage >= n;

  if (upTo(2)) out.push(...IDENTITY);
  // Stage 3 (BI running) needs no event: REFERRAL_RECEIVED starts BI, and COMPLETE_BI submits the PA when one is required.

  if (deniedToCashOffer(flowType, choices)) {
    // The `pa` fork's denied exit: the PA is denied, the agent sends the cash offer, the patient pays, and the case goes on to the
    // address and date as it does after an approval.
    if (upTo(4)) out.push(ev("COMPLETE_BI", "crm"), ev("DENY_PA", "provider"));
    if (upTo(5)) {
      out.push(
        ev("SEND_CASH_OFFER", "crm"),
        ev("PATIENT_PAYS", "patient"),
        ev("VERIFY_PAYMENT", "crm"),
        ev("PATIENT_SETS_ADDRESS", "patient"),
        ev("PATIENT_SELECTS_SHIP_DATE", "patient"),
      );
    }
  } else {
    if (upTo(4)) {
      out.push(
        ev("COMPLETE_BI", "crm"),
        ev("APPROVE_PA", "crm"),
        ev("VERIFY_PA_APPROVED_SMS", "patient"),
        ev("VERIFY_PA_APPROVED_OTP", "patient"),
      );
    }
    if (upTo(5)) {
      out.push(
        ev("SELECT_PRICING_OPTION", "patient", { option: "retail" }),
        ev("PATIENT_SETS_ADDRESS", "patient"),
        ev("PATIENT_SELECTS_SHIP_DATE", "patient"),
      );
    }
  }

  if (upTo(6)) out.push(ev("FILL_RX", "crm"));
  if (upTo(7)) out.push(ev("READY_RX", "field"), ev("SHIP_RX", "crm"));
  if (upTo(8)) out.push(ev("DELIVER_RX", "crm"));
  return out;
}
