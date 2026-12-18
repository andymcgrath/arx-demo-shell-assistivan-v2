/**
 * Event lists for every flow and branch the demo supports today.
 *
 * Each list is what the UI dispatches, in order, for that story. Several of
 * these decisions (which BI result to send, approve or deny the PA) currently
 * live in React effects in portals/crm/pages/Index.tsx, not in the machines.
 * They are written out here so the refactor can move them into scenario
 * definitions and prove nothing changed.
 *
 * After the refactor, each entry becomes a scenario test (CLAUDE.md rule 8).
 */
import type { FlowType, WorkflowData } from "@/engine/types";
import type { Step } from "./harness";

const PHARMACY = {
  name: "Test Pharmacy",
  address: "1 Main St",
  city: "Orlando",
  state: "FL",
  zip: "32801",
  phone: "(555) 555-0100",
};

const verifyIdentity: Step[] = [{ type: "VERIFY_SMS" }, { type: "VERIFY_OTP" }, { type: "CONFIRM_CONSENT" }];
const fulfillment: Step[] = [{ type: "FILL_RX" }, { type: "READY_RX" }, { type: "SHIP_RX" }, { type: "DELIVER_RX" }];
const addressAndDate: Step[] = [{ type: "PATIENT_SETS_ADDRESS" }, { type: "PATIENT_SELECTS_SHIP_DATE" }];
const paApprovedReverify: Step[] = [{ type: "VERIFY_PA_APPROVED_SMS" }, { type: "VERIFY_PA_APPROVED_OTP" }];

/**
 * Named end states (CLAUDE.md rule 8). A scenario's event list must reach one. A golden path that ends
 * somewhere else, or stops early, fails. Each end state is a test of the data, not of a screen.
 */
export const END_STATES = {
  /** The Rx was delivered. */
  delivered: (d: WorkflowData) => d.pharmacyStatus === "delivered",
  /** The Rx was delivered, and the patient answered Triage's three intake questions on the way (Standard). */
  triage_intake_answered: (d: WorkflowData) =>
    d.pharmacyStatus === "delivered" && !!d.additionalMedicationsReviewed && !!d.allergiesReviewed && !!d.pharmacistConsultAnswered && d.pharmacistConsultRequested === true,
  /** The Rx was delivered, an agent announced the PA, and the patient took every step after delivery (Standard). */
  adherence_complete: (d: WorkflowData) =>
    d.pharmacyStatus === "delivered" && !!d.paApprovalAnnounced && !!d.firstDoseEducationViewed && !!d.articlesViewed && !!d.refillRequested && !!d.reVerificationAcknowledged,
  /** The PA was denied and the scenario stops there. */
  pa_denied: (d: WorkflowData) => d.paStatus === "denied" && d.pharmacyStatus === "none",
  /** The Rx went to the provider, and the patient verified the transfer SMS. */
  provider_transferred: (d: WorkflowData) => d.providerTransferStatus === "notified" && d.providerTransferSmsVerified,
  /** The PA was approved, the patient verified it, and the Rx went to the assigned pharmacy. No fulfillment follows. */
  pharmacy_transferred: (d: WorkflowData) => d.pharmacyAssigned && d.paApprovedOtpVerified && d.selectedPharmacy !== null && d.pharmacyStatus === "none",
  /** Buy and Bill: the PA was approved and verified, copay was enrolled, and a claim is in review. No pharmacy, nothing ships. */
  buy_and_bill_claim_filed: (d: WorkflowData) =>
    d.paStatus === "approved" && d.paApprovedOtpVerified && d.copayEnrolled && (d.copayClaims?.length ?? 0) > 0 && !d.pharmacyAssigned && d.pharmacyStatus === "none",
  /** An HCP enrolled the patient on the client's web page, and the patient verified the phone and consented. No BI, PA, or order follows. */
  enrolled: (d: WorkflowData) => d.enrollmentStatus === "enrolled" && d.smsVerified && d.otpVerified && d.consentStatus === "confirmed" && d.biStatus === "none",
} as const;

export type EndState = keyof typeof END_STATES;

export interface Scenario {
  /** Fixture file name and test title. */
  name: string;
  /** The named end state the steps must reach. */
  endsAt: EndState;
  flowType: FlowType;
  /** Fork picks the run starts with, as a demo in a brand file would pass them. */
  choices?: Record<string, string>;
  steps: Step[];
  /** Step indexes the machine is expected to ignore (no transition). Everything else must be accepted. */
  ignored?: number[];
}

/** Fork picks a scenario's own steps imply, which a demo in a brand file would pass as its choices. */
export const DEMO_CHOICES: Record<string, Record<string, string>> = {
  "coa-dtp-pa-denied-cash-offer": { pa: "denied" },
  "coa-coverage-2-medical-covered-provider-transfer": { bi: "medical_covered" },
  "coa-coverage-3-no-coverage-cash-pay": { bi: "no_coverage" },
};

export const SCENARIOS: Scenario[] = [
  // ── Standard (fax) and PAP. BI starts when the patient consents, so no RUN_BI step. ──
  {
    name: "fax-standard-pa-approved",

    endsAt: "delivered",
    flowType: "Fax_QS_PA_Approved",
    steps: [
      { type: "REFERRAL_RECEIVED" }, { type: "INVITE" }, ...verifyIdentity,
      { type: "COMPLETE_BI", result: "coverage_found" },
      { type: "SUBMIT_PA" }, { type: "APPROVE_PA" },
      { type: "SELECT_PHARMACY", pharmacy: PHARMACY },
      ...fulfillment,
    ],
  },
  // Standard with the patient's Triage intake: other medications, allergies, then a pharmacist call, once the PA is approved
  // and before the pharmacy fills. The intake gates nothing, so the golden path above runs without it.
  {
    name: "fax-standard-triage-intake",
    endsAt: "triage_intake_answered",
    flowType: "Fax_QS_PA_Approved",
    steps: [
      { type: "REFERRAL_RECEIVED" }, { type: "INVITE" }, ...verifyIdentity,
      { type: "COMPLETE_BI", result: "coverage_found" },
      { type: "SUBMIT_PA" }, { type: "APPROVE_PA" },
      { type: "SUBMIT_ADDITIONAL_MEDICATIONS", medications: ["Metformin", "Vitamin D"] },
      { type: "SUBMIT_ALLERGIES", allergies: ["Penicillin"] },
      { type: "ANSWER_PHARMACIST_CONSULT", requested: true },
      { type: "SELECT_PHARMACY", pharmacy: PHARMACY },
      ...fulfillment,
    ],
  },
  // Standard through to the end of the journey: an agent announces the approved PA, and after delivery the patient watches the
  // first-dose guide, opens the articles, requests a refill, and opens the re-verification placeholder. The intake comes after the announcement.
  {
    name: "fax-standard-adherence",
    endsAt: "adherence_complete",
    flowType: "Fax_QS_PA_Approved",
    steps: [
      { type: "REFERRAL_RECEIVED" }, { type: "INVITE" }, ...verifyIdentity,
      { type: "COMPLETE_BI", result: "coverage_found" },
      { type: "SUBMIT_PA" }, { type: "APPROVE_PA" },
      { type: "ANNOUNCE_PA_APPROVED" },
      { type: "SUBMIT_ADDITIONAL_MEDICATIONS", medications: [] }, { type: "SUBMIT_ALLERGIES", allergies: [] }, { type: "ANSWER_PHARMACIST_CONSULT", requested: false },
      { type: "SELECT_PHARMACY", pharmacy: PHARMACY },
      ...fulfillment,
      { type: "VIEW_FIRST_DOSE_EDUCATION" }, { type: "VIEW_ARTICLES" }, { type: "REQUEST_REFILL" }, { type: "ACKNOWLEDGE_REVERIFICATION" },
    ],
  },
  // PrES, an extra entry point on Standard (the `entry` fork's `pres` exit): the HCP's enrollment on the engagement site creates the case
  // the way the faxed referral does. The invite, consent, BI, PA and fulfillment that follow are the fax path's.
  {
    name: "fax-standard-pres",

    endsAt: "delivered",
    flowType: "Fax_QS_PA_Approved",
    choices: { entry: "pres" },
    steps: [
      { type: "PRES_SUBMIT", prescriberNpi: "1234567893" }, { type: "INVITE" }, ...verifyIdentity,
      { type: "COMPLETE_BI", result: "coverage_found" },
      { type: "SUBMIT_PA" }, { type: "APPROVE_PA" },
      { type: "SELECT_PHARMACY", pharmacy: PHARMACY },
      ...fulfillment,
    ],
  },
  {
    name: "fax-standard-pa-denied",

    endsAt: "pa_denied",
    flowType: "Fax_QS_PA_Approved",
    steps: [
      { type: "REFERRAL_RECEIVED" }, { type: "INVITE" }, ...verifyIdentity,
      { type: "COMPLETE_BI", result: "coverage_found" },
      { type: "SUBMIT_PA" }, { type: "DENY_PA" },
    ],
  },
  {
    name: "fax-pap-audit",

    endsAt: "delivered",
    flowType: "Fax_PAP_Audit",
    steps: [
      { type: "REFERRAL_RECEIVED" }, { type: "INVITE" }, ...verifyIdentity,
      { type: "COMPLETE_BI", result: "no_insurance" },
      { type: "SEND_PAP_SMS" }, { type: "VERIFY_PAP_SMS" }, { type: "VERIFY_PAP_OTP" },
      { type: "START_INCOME_QUALIFICATION" }, { type: "VERIFY_INCOME" },
      ...addressAndDate,
      { type: "SELECT_PHARMACY", pharmacy: PHARMACY },
      ...fulfillment,
    ],
  },

  // ── CoAssist: DTP ────────────────────────────────────────────────────
  {
    name: "coa-dtp-pa-approved-retail",

    endsAt: "delivered",
    flowType: "CoA_DTP",
    steps: [
      { type: "REFERRAL_RECEIVED" }, ...verifyIdentity,
      { type: "COMPLETE_BI", result: "coverage_found" },
      { type: "APPROVE_PA" }, ...paApprovedReverify,
      { type: "SELECT_PRICING_OPTION", option: "retail" },
      { type: "SELECT_PHARMACY", pharmacy: PHARMACY },
      ...addressAndDate, ...fulfillment,
    ],
  },
  {
    // BI and PA run off the eRx alone, so the PA can be approved while the patient is still
    // enrolling. They are in the app, so after they consent they go straight to pricing: no
    // PA-approved SMS and no second one-time code.
    name: "coa-dtp-pa-approved-before-patient-consent",

    endsAt: "delivered",
    flowType: "CoA_DTP",
    steps: [
      { type: "REFERRAL_RECEIVED" },
      { type: "COMPLETE_BI", result: "coverage_found" },
      { type: "APPROVE_PA" },
      ...verifyIdentity,
      { type: "SELECT_PRICING_OPTION", option: "retail" },
      { type: "SELECT_PHARMACY", pharmacy: PHARMACY },
      ...addressAndDate, ...fulfillment,
    ],
  },
  {
    name: "coa-dtp-pa-approved-self-pay",

    endsAt: "delivered",
    flowType: "CoA_DTP",
    steps: [
      { type: "REFERRAL_RECEIVED" }, ...verifyIdentity,
      { type: "COMPLETE_BI", result: "coverage_found" },
      { type: "APPROVE_PA" }, ...paApprovedReverify,
      { type: "SELECT_SELF_PAY" },
      ...addressAndDate, ...fulfillment,
    ],
  },
  {
    name: "coa-dtp-pa-denied-cash-offer",

    endsAt: "delivered",
    flowType: "CoA_DTP",
    steps: [
      { type: "REFERRAL_RECEIVED" }, ...verifyIdentity,
      { type: "COMPLETE_BI", result: "coverage_found" },
      { type: "DENY_PA" },
      { type: "SEND_CASH_OFFER" }, { type: "PATIENT_PAYS" }, { type: "VERIFY_PAYMENT" },
      ...addressAndDate, ...fulfillment,
    ],
  },

  // ── CoAssist: Copay ──────────────────────────────────────────────────
  {
    name: "coa-copay-enroll-then-mail-order",

    endsAt: "delivered",
    flowType: "CoA_Copay",
    steps: [
      { type: "REFERRAL_RECEIVED" }, ...verifyIdentity,
      { type: "COMPLETE_BI", result: "coverage_found" },
      { type: "APPROVE_PA" }, ...paApprovedReverify,
      { type: "SELECT_SELF_PAY" },
      { type: "SELECT_PRICING_OPTION", option: "mail_order" },
      ...addressAndDate, ...fulfillment,
    ],
  },
  {
    name: "coa-copay-direct-retail",

    endsAt: "delivered",
    flowType: "CoA_Copay",
    steps: [
      { type: "REFERRAL_RECEIVED" }, ...verifyIdentity,
      { type: "COMPLETE_BI", result: "coverage_found" },
      { type: "APPROVE_PA" }, ...paApprovedReverify,
      { type: "SELECT_PRICING_OPTION", option: "retail" },
      { type: "SELECT_PHARMACY", pharmacy: PHARMACY },
      ...addressAndDate, ...fulfillment,
    ],
  },

  // ── CoAssist: Web Copay (a client web page starts the case; no CRM) ──────
  // WEB_SUBMIT starts BI, which stays in flight until the presenter opens the Gateway (VIEW_GATEWAY). COMPLETE_BI and
  // APPROVE_PA are system triggers on a delay in the demo, so the golden path sends them. The patient checks pricing on
  // the coverage summary (no PA text), enrolls in copay, then picks Mail Order.
  {
    name: "coa-web-copay-check-pricing-then-copay",

    endsAt: "delivered",
    flowType: "CoA_Web_Copay",
    steps: [
      { type: "WEB_SUBMIT" },
      { type: "VIEW_GATEWAY" },
      { type: "COMPLETE_BI" },
      { type: "APPROVE_PA" },
      { type: "CHECK_PRICING" },
      { type: "SELECT_SELF_PAY" },
      { type: "SELECT_PRICING_OPTION", option: "mail_order" },
      ...addressAndDate, ...fulfillment,
    ],
  },

  // ── CoAssist: Web PAP (a client web page starts the case, BI finds no coverage; the case is in the CRM) ──
  // WEB_SUBMIT starts BI, the agent opens the BI stage in the CRM and it returns, and the free drug program takes over: transfer text, application
  // update text and code, income form, address and date, then fulfillment. No enrollment text, code, or consent.
  {
    name: "coa-web-pap",
    endsAt: "delivered",
    flowType: "CoA_Web_PAP",
    steps: [
      { type: "WEB_SUBMIT" },
      { type: "COMPLETE_BI" },
      { type: "VERIFY_PAP_TRANSFER_SMS" },
      // The transfer text's tap also confirms the application update, so there is no VERIFY_PAP_SMS.
      { type: "VERIFY_PAP_OTP" },
      { type: "START_INCOME_QUALIFICATION" }, { type: "VERIFY_INCOME" },
      ...addressAndDate,
      ...fulfillment,
    ],
  },

  // ── CoAssist: Web, HCP enrolls then the patient authorizes (PrES then PES on the client's web page) ──
  // The HCP's submit on the PrES site enrolls the case and starts BI. The agent opens the BI stage and no coverage comes back. The
  // agent sends the application update from the Fulfillment Center, the patient taps it, and the case follows the free drug program
  // to delivery.
  {
    name: "coa-web-hcp-patient",
    endsAt: "delivered",
    flowType: "CoA_Web_HCP_Patient",
    choices: { audience: "hcp", bi: "no_coverage_pap" },
    steps: [
      { type: "HCP_REFERRAL_SUBMIT", prescriberNpi: "1234567893" },
      { type: "COMPLETE_BI" },
      { type: "SEND_PAP_SMS" }, { type: "VERIFY_PAP_SMS" },
      { type: "START_INCOME_QUALIFICATION" }, { type: "VERIFY_INCOME" },
      ...addressAndDate,
      ...fulfillment,
    ],
  },

  // PES: the patient enrolls themself on the PES site (the `audience` fork's `patient` exit). Their submit enrolls the case and starts BI the
  // same way the HCP's does, and everything after it is the PrES path above.
  {
    name: "coa-web-pes",
    endsAt: "delivered",
    flowType: "CoA_Web_HCP_Patient",
    choices: { audience: "patient", bi: "no_coverage_pap" },
    steps: [
      { type: "PES_SUBMIT", prescriberNpi: "1234567893" },
      { type: "COMPLETE_BI" },
      { type: "SEND_PAP_SMS" }, { type: "VERIFY_PAP_SMS" },
      { type: "START_INCOME_QUALIFICATION" }, { type: "VERIFY_INCOME" },
      ...addressAndDate,
      ...fulfillment,
    ],
  },

  // ── CoAssist: HCP enrollment (the HCP enrolls on the client's web page; the patient consents; the case ends) ──
  {
    name: "coa-hcp-enroll-patient-consents",
    endsAt: "enrolled",
    flowType: "CoA_HCP_Enroll",
    steps: [
      { type: "HCP_ENROLL_SUBMIT", prescriberNpi: "1234567893" },
      { type: "VERIFY_SMS" },
      { type: "VERIFY_OTP" },
      { type: "CONFIRM_CONSENT" },
    ],
  },

  // ── CoAssist: Coverage (three BI outcomes) ───────────────────────────────
  {
    name: "coa-coverage-1-pharmacy-covered",

    endsAt: "delivered",
    flowType: "CoA_Coverage",
    steps: [
      { type: "REFERRAL_RECEIVED" }, ...verifyIdentity,
      { type: "COMPLETE_BI", pharmacyBenefitStatus: "covered", medicalBenefitStatus: "not_covered" },
      { type: "APPROVE_PA" }, ...paApprovedReverify,
      { type: "SELECT_PHARMACY", pharmacy: PHARMACY },
      ...fulfillment,
    ],
  },
  {
    // BI finds pharmacy coverage, so a PA is required and starts on its own. The PA is approved. The scenario assigns
    // the pharmacy, so the patient never picks one: after the PA-approved OTP the Rx is handed over and fulfillment follows.
    name: "coa-pharmacy-transfer",
    endsAt: "delivered",
    flowType: "CoA_Coverage",
    choices: { bi: "pharmacy_transfer", pa: "approved" },
    steps: [
      { type: "REFERRAL_RECEIVED" }, ...verifyIdentity,
      { type: "COMPLETE_BI", pharmacyBenefitStatus: "covered", medicalBenefitStatus: "not_covered" },
      { type: "APPROVE_PA" }, ...paApprovedReverify,
      ...fulfillment,
    ],
  },
  {
    name: "coa-coverage-2-medical-covered-provider-transfer",

    endsAt: "provider_transferred",
    flowType: "CoA_Coverage",
    steps: [
      { type: "REFERRAL_RECEIVED" }, ...verifyIdentity,
      { type: "COMPLETE_BI", pharmacyBenefitStatus: "covered", medicalBenefitStatus: "covered" },
      { type: "NOTIFY_PROVIDER_TRANSFER" }, { type: "VERIFY_PROVIDER_TRANSFER_SMS" },
    ],
  },
  {
    name: "coa-coverage-3-no-coverage-cash-pay",

    endsAt: "delivered",
    flowType: "CoA_Coverage",
    steps: [
      { type: "REFERRAL_RECEIVED" }, ...verifyIdentity,
      { type: "COMPLETE_BI", pharmacyBenefitStatus: "not_covered", medicalBenefitStatus: "not_covered" },
      { type: "VERIFY_CASH_OFFER_SMS" }, { type: "SELECT_SELF_PAY" },
      { type: "PATIENT_PAYS" }, { type: "VERIFY_PAYMENT" },
      ...addressAndDate, ...fulfillment,
    ],
  },

  // ── iAssist ──────────────────────────────────────────────────────────
  // BI starts with the referral. A BI that requires a PA submits it. No RUN_BI or SUBMIT_PA steps.
  {
    name: "iassist-pa-approved",

    endsAt: "delivered",
    flowType: "iAssist_PA_Approved",
    steps: [
      { type: "REFERRAL_RECEIVED" }, ...verifyIdentity,
      { type: "COMPLETE_BI", result: "coverage_found" },
      { type: "APPROVE_PA" }, ...paApprovedReverify,
      { type: "SELECT_PRICING_OPTION", option: "retail" },
      { type: "SELECT_PHARMACY", pharmacy: PHARMACY },
      ...addressAndDate, ...fulfillment,
    ],
  },
  {
    // The PA is approved while the patient is still enrolling. They are in the app, so after they consent
    // they go straight to pricing: no PA-approved SMS and no second one-time code.
    name: "iassist-pa-approved-before-patient-consent",

    endsAt: "delivered",
    flowType: "iAssist_PA_Approved",
    steps: [
      { type: "REFERRAL_RECEIVED" },
      { type: "COMPLETE_BI", result: "coverage_found" }, { type: "APPROVE_PA" },
      ...verifyIdentity,
      { type: "SELECT_SELF_PAY" },
      ...addressAndDate,
      { type: "PATIENT_PAYS" }, { type: "VERIFY_PAYMENT" },
      ...fulfillment,
    ],
  },
  {
    name: "iassist-pa-denied-appeal",

    endsAt: "delivered",
    flowType: "iAssist_PAP",
    steps: [
      { type: "REFERRAL_RECEIVED" }, ...verifyIdentity,
      { type: "COMPLETE_BI", result: "coverage_found" },
      { type: "DENY_PA" }, { type: "INITIATE_APPEAL" }, { type: "APPROVE_APPEAL" },
      { type: "PATIENT_SELECTS_INFUSION_DATE" },
      { type: "SELECT_PHARMACY", pharmacy: PHARMACY },
      ...fulfillment,
    ],
  },

  {
    // The medical benefit covers it and a PA is required. The Rx transfers to an
    // assigned pharmacy for dispensing once the PA-approved OTP verifies. No pricing, scheduling, payment, or fulfillment.
    name: "iassist-medical-transfer",
    endsAt: "pharmacy_transferred",
    flowType: "iAssist_Medical_Transfer",
    steps: [
      { type: "REFERRAL_RECEIVED" }, ...verifyIdentity,
      { type: "COMPLETE_BI" }, { type: "APPROVE_PA" }, ...paApprovedReverify,
    ],
  },

  {
    // Buy and Bill. The HCP runs eMedBV and enrolls the patient in copay, then submits. BI completing starts the PA,
    // which approves, and the patient verifies the approval. The HCP files a copay claim. No pharmacy, nothing ships.
    name: "iassist-buy-and-bill",
    endsAt: "buy_and_bill_claim_filed",
    flowType: "iAssist_Buy_And_Bill",
    steps: [
      { type: "RUN_MEDBV" }, { type: "ENROLL_COPAY" },
      { type: "REFERRAL_RECEIVED" }, ...verifyIdentity,
      { type: "COMPLETE_BI" }, { type: "APPROVE_PA" }, ...paApprovedReverify,
      { type: "SUBMIT_COPAY_CLAIM", dateOfService: "2026-01-20" },
    ],
  },

  {
    // Buy and Bill, free drug (PAP). eMedBV finds no coverage, so no PA and no copay. The patient verifies the application
    // update, agrees to the credit check and confirms income. The CRM agent approves the application, the patient picks a date, then the agent triages to the site of care.
    name: "iassist-buy-and-bill-pap",
    endsAt: "delivered",
    flowType: "iAssist_Buy_And_Bill_PAP",
    steps: [
      { type: "RUN_MEDBV" },
      { type: "REFERRAL_RECEIVED" }, ...verifyIdentity,
      { type: "COMPLETE_BI" },
      { type: "SEND_PAP_SMS" }, { type: "VERIFY_PAP_SMS" }, { type: "VERIFY_PAP_OTP" },
      { type: "VERIFY_INCOME", householdSize: "2", householdIncome: "62000" },
      { type: "APPROVE_PAP" }, { type: "VERIFY_PA_APPROVED_SMS" }, { type: "VERIFY_PA_APPROVED_OTP" },
      { type: "PATIENT_SELECTS_INFUSION_DATE", date: "2026-02-10T15:00:00.000Z" },
      { type: "SELECT_PHARMACY", pharmacy: PHARMACY },
      ...fulfillment,
    ],
  },

  {
    // The same outcome as iassist-medical-transfer, from a CoAssist start. The medical benefit covers it and a PA is
    // required. The Rx transfers to the assigned site of care once the PA-approved OTP verifies.
    name: "coa-medical-transfer",
    endsAt: "pharmacy_transferred",
    flowType: "CoA_Medical_Transfer",
    steps: [
      { type: "REFERRAL_RECEIVED" }, ...verifyIdentity,
      { type: "COMPLETE_BI" }, { type: "APPROVE_PA" }, ...paApprovedReverify,
    ],
  },

  {
    // APA with the pharmacy the prescriber picked on the eRx. The pharmacy benefit covers it (`pharmacy_covered`), so BI
    // says a PA is required and the form email goes to the prescriber. They open the link, verify by NPI, and submit, which
    // starts the PA. The PA is approved and the patient verifies it, then schedules the delivery. The agent dispatches to the
    // pharmacy from the eRx, and it ships.
    name: "coa-apa-specialty-pharmacy",
    endsAt: "delivered",
    flowType: "CoA_APA_Specialty",
    choices: { bi: "pharmacy_covered", pa: "approved" },
    steps: [
      { type: "REFERRAL_RECEIVED", pharmacy: { name: "Specialty Pharmacy", address: "1 Main St", city: "Orlando", state: "FL", zip: "32801", phone: "(800) 555-0100" } }, ...verifyIdentity,
      { type: "COMPLETE_BI" },
      { type: "OPEN_PA_FORM_LINK" }, { type: "VERIFY_PRESCRIBER", npi: "1234567890", pin: "4321" }, { type: "SUBMIT_PA_FORM" },
      { type: "APPROVE_PA" }, ...paApprovedReverify,
      { type: "PATIENT_SETS_ADDRESS" }, { type: "PATIENT_SELECTS_SHIP_DATE" },
      ...fulfillment,
    ],
  },

  {
    // APA, then financial assistance. The PA is approved and verified, then the patient applies for the free drug program,
    // qualifies, and chooses PAP (the program turns active and the case clears to dispatch). The prescriber's pharmacy ships.
    name: "coa-apa-assistance-pap",
    endsAt: "delivered",
    flowType: "CoA_APA_Assistance",
    choices: { bi: "pharmacy_covered", pa: "approved" },
    steps: [
      { type: "REFERRAL_RECEIVED", pharmacy: { name: "Specialty Pharmacy", address: "1 Main St", city: "Orlando", state: "FL", zip: "32801", phone: "(800) 555-0100" } }, ...verifyIdentity,
      { type: "COMPLETE_BI" },
      { type: "OPEN_PA_FORM_LINK" }, { type: "VERIFY_PRESCRIBER", npi: "1234567890", pin: "4321" }, { type: "SUBMIT_PA_FORM" },
      { type: "APPROVE_PA" }, ...paApprovedReverify,
      { type: "SEND_PAP_SMS" }, { type: "VERIFY_PAP_SMS" }, { type: "VERIFY_PAP_OTP" },
      { type: "START_INCOME_QUALIFICATION" }, { type: "VERIFY_INCOME" },
      { type: "CHOOSE_ASSISTANCE", option: "pap" },
      { type: "PATIENT_SETS_ADDRESS" }, { type: "PATIENT_SELECTS_SHIP_DATE" },
      ...fulfillment,
    ],
  },

  {
    // The same case, but the patient qualifies for the free drug program and chooses the copay program instead. Qualifying
    // committed nothing, so PAP stays inactive.
    name: "coa-apa-assistance-copay",
    endsAt: "delivered",
    flowType: "CoA_APA_Assistance",
    choices: { bi: "pharmacy_covered", pa: "approved" },
    steps: [
      { type: "REFERRAL_RECEIVED", pharmacy: { name: "Specialty Pharmacy", address: "1 Main St", city: "Orlando", state: "FL", zip: "32801", phone: "(800) 555-0100" } }, ...verifyIdentity,
      { type: "COMPLETE_BI" },
      { type: "OPEN_PA_FORM_LINK" }, { type: "VERIFY_PRESCRIBER", npi: "1234567890", pin: "4321" }, { type: "SUBMIT_PA_FORM" },
      { type: "APPROVE_PA" }, ...paApprovedReverify,
      { type: "SEND_PAP_SMS" }, { type: "VERIFY_PAP_SMS" }, { type: "VERIFY_PAP_OTP" },
      { type: "START_INCOME_QUALIFICATION" }, { type: "VERIFY_INCOME" },
      { type: "CHOOSE_ASSISTANCE", option: "copay" },
      { type: "PATIENT_SETS_ADDRESS" }, { type: "PATIENT_SELECTS_SHIP_DATE" },
      ...fulfillment,
    ],
  },

  {
    // No coverage. BI finds none, so the case transfers to the patient support program (the referral fires on its own).
    // The patient taps the transfer text, then the application update and its code, enrolls, and verifies income. The
    // assigned pharmacy dispenses. No PA, cash offer, or payment.
    name: "coa-pap",
    endsAt: "delivered",
    flowType: "CoA_PAP",
    steps: [
      { type: "REFERRAL_RECEIVED" }, ...verifyIdentity,
      { type: "COMPLETE_BI" },
      { type: "VERIFY_PAP_TRANSFER_SMS" },
      // The transfer text's tap also confirms the application update, so there is no VERIFY_PAP_SMS.
      { type: "VERIFY_PAP_OTP" },
      { type: "START_INCOME_QUALIFICATION" }, { type: "VERIFY_INCOME" },
      ...addressAndDate,
      ...fulfillment,
    ],
  },

  // ── Provider e-sign (placeholder, reuses PAP shape) ─────────────────
  {
    name: "pres-pap",

    endsAt: "delivered",
    flowType: "PrES_PAP",
    steps: [
      { type: "REFERRAL_RECEIVED" }, { type: "INVITE" }, ...verifyIdentity,
      { type: "COMPLETE_BI", result: "no_insurance" },
      { type: "SEND_PAP_SMS" }, { type: "VERIFY_PAP_SMS" },
      { type: "START_INCOME_QUALIFICATION" }, { type: "VERIFY_INCOME" },
      ...addressAndDate,
      { type: "SELECT_PHARMACY", pharmacy: PHARMACY },
      ...fulfillment,
    ],
  },
];
