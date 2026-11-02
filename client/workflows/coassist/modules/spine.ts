/**
 * The spine: BI and PA. Every scenario passes through it, so these rules belong to no module.
 *
 * The CRM reports "the agent is looking at this stage" (VIEW_STAGE) and "left it" (LEAVE_STAGE). The machine owns
 * the delay and the outcome. Leaving the stage cancels a pending reveal. The `bi` and `pa` forks decide the outcomes.
 */
import type { CoassistContent } from "../scenarios";
import type { CoaRule } from "./shared";
import { nowIso, neitherCovered, REVEAL_MS } from "./shared";
import { assignsWithoutPa, resolveBi, submitPaRule } from "../../shared/bi";
import { assignedPharmacy } from "../../shared/assignment";
import { exitFor } from "@/engine/workflow/forks";
import { PA_FORK, biForkFor } from "../forks";
import { WEB_PA_MS } from "./web_handoff";
import { startsPaOnItsOwn } from "../../shared/apa";
import { incomeStartsOnTimer } from "../../shared/income";

/** How long after BI completes the application update text goes out when income starts on a timer. */
const INCOME_START_MS = 2000;

export const SPINE_RULES: CoaRule[] = [
  {
    id: "spine.run_bi",
    on: "RUN_BI",
    when: (d) => d.enrollmentStatus === "enrolled" && d.biStatus === "none",
    set: () => ({ biStatus: "running" }),
    emit: { portal: "analytics", step: 6 },
  },
  {
    // One BI resolves to the exit the scenario's `bi` fork picked (forks.ts). An event that carries the two benefit
    // statuses still wins, so a replay or a test can force one. `biResult` is derived from the statuses.
    id: "spine.complete_bi",
    on: "COMPLETE_BI",
    autoOnly: true,
    when: (d) => d.biStatus === "running",
    set: (d, e, s) => {
      const fork = biForkFor(d.flowType);
      const bi = resolveBi(fork, d, e);
      // Neither covered: the cash-offer SMS goes out automatically. The free drug program transfer sends none.
      const neither = bi.pharmacyBenefitStatus === "not_covered" && bi.medicalBenefitStatus === "not_covered";
      const noPa = assignsWithoutPa(fork, d);
      // The free drug program has no PA to wait for, so the dispensing pharmacy is known now. Dispatch waits for income.
      return { ...bi, cashOfferSmsSent: neither && !noPa, ...(noPa ? assignedPharmacy({ ...d, ...bi }, s) : {}) };
    },
    emit: [
      { portal: "analytics", step: 7 },
      { type: "SEND_CASH_OFFER_SMS", portal: "crm", step: 9, when: (d) => neitherCovered(d) && d.cashOfferSmsSent },
    ],
    // The eRx holds everything the PA needs, so it starts on its own. SUBMIT_PA ignores it unless the exit requires a PA.
    // The free drug program exit has none, and its referral starts on its own instead. Each is ignored where it does not hold.
    then: [
      // The `apa` and `apa_skip` variants of `prior_authorization` send the prescriber a form instead (workflows/shared/apa.ts).
      { trigger: "system", when: (_d, _e, s) => startsPaOnItsOwn(s), send: () => ({ type: "SUBMIT_PA" }) },
      { trigger: "system", send: () => ({ type: "SEND_PA_FORM" }) },
      { trigger: "system", send: () => ({ type: "REFER_TO_PSP" }) },
      // `income_qualification` with `trigger: "system"` starts its application update text on a timer. Ignored otherwise.
      { trigger: "system", id: "income-start", after: INCOME_START_MS, when: (_d, _e, s) => incomeStartsOnTimer(s), send: () => ({ type: "SEND_PAP_SMS" }) },
    ],
  },
  {
    // The BI result lands after a delay once the agent opens the BI stage. The `bi` fork's exit decides it. The stage
    // event may also carry statuses, which COMPLETE_BI prefers.
    id: "spine.view_stage.bi",
    on: "VIEW_STAGE",
    snapshot: false,
    when: (d, e) => e.stage === "BI" && d.biStatus === "running",
    then: {
      trigger: "agent",
      id: "bi-reveal",
      after: REVEAL_MS,
      send: (d, e) => ({
        type: "COMPLETE_BI",
        pharmacyBenefitStatus: e.pharmacyBenefitStatus,
        medicalBenefitStatus: e.medicalBenefitStatus,
      }),
    },
  },
  {
    id: "spine.view_stage.pa",
    on: "VIEW_STAGE",
    snapshot: false,
    when: (d, e) => e.stage === "PA" && d.paStatus === "submitted",
    then: {
      trigger: "agent",
      id: "pa-decision",
      after: REVEAL_MS,
      // The `pa` fork's exit decides the outcome. Coverage pins `approved`.
      send: (d) => ({ type: exitFor(PA_FORK, d).id === "denied" ? "DENY_PA" : "APPROVE_PA" }),
    },
  },
  { id: "spine.leave_stage.bi", on: "LEAVE_STAGE", snapshot: false, when: (_d, e) => e.stage === "BI", cancel: ["bi-reveal"] },
  { id: "spine.leave_stage.pa", on: "LEAVE_STAGE", snapshot: false, when: (_d, e) => e.stage === "PA", cancel: ["pa-decision"] },
  {
    ...submitPaRule<CoassistContent>(),
    // The web source holds the PA until the presenter opens the Gateway after the patient enrolls (web_handoff.ts).
    when: (d, e, s) => (submitPaRule<CoassistContent>().when?.(d, e, s) ?? true) && (s.recipe?.source !== "web" || d.gatewayViewed),
    // The web source has no CRM, so nobody opens the PA stage. The decision lands on its own (APA through the gateway).
    then: {
      trigger: "system",
      id: "web-pa-decision",
      after: WEB_PA_MS,
      when: (_d, _e, s) => s.recipe?.source === "web",
      send: (d) => ({ type: exitFor(PA_FORK, d).id === "denied" ? "DENY_PA" : "APPROVE_PA" }),
    },
  },
  {
    id: "spine.approve_pa",
    on: "APPROVE_PA",
    autoOnly: true,
    when: (d) => d.paStatus === "submitted",
    set: () => ({ paStatus: "approved", paApprovedAt: nowIso() }),
    emit: { portal: "provider", step: 9 },
  },
];
