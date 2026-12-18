/**
 * Standard workflow rules (Fax_QS_PA_Approved): a faxed referral, BI after consent,
 * a manual PA, then fulfillment.
 *
 * The PA is manual (CLAUDE.md rule 11, `fax` intake). Nothing starts it when BI
 * completes. An email asks the provider, and the provider's submission in the
 * Provider portal sends SUBMIT_PA. The precondition is the same as for an `erx`
 * workflow: a completed BI whose result says a PA is required.
 */
import { INTAKE_RULES, REVEAL_MS, SHIPPING_RULES, type IntakeRule } from "../shared/intake";
import { entryOf } from "./forks";

const nowIso = () => new Date().toISOString();

/**
 * The faxed referral belongs to the `fax` entry. PRES_SUBMIT is the other entry: the HCP's enrollment on the engagement site. It
 * creates the case with the same data, and the invite, consent and BI that follow are shared. Each precondition keeps its event to
 * its own entry, and the submit is a `system` step (the page fires it).
 */
const FAX_ONLY = (r: IntakeRule): IntakeRule => (r.on === "REFERRAL_RECEIVED" ? { ...r, when: (d, e, s) => entryOf(d) === "fax" && (r.when?.(d, e, s) ?? true) } : r);

export const STANDARD_RULES: IntakeRule[] = [
  ...INTAKE_RULES.map(FAX_ONLY),
  {
    on: "PRES_SUBMIT",
    when: (d) => d.enrollmentStatus === "none" && entryOf(d) === "pres",
    // No text yet: the agent's invite (INVITE) sends it. Until then the patient's app stays locked. If it showed the text here, the
    // patient could tap through while the invite was still missing, and every step would be refused (VERIFY_SMS needs the invite).
    set: (_d, e) => ({ enrollmentStatus: "enrolled", prescriberNpi: typeof e.prescriberNpi === "string" ? e.prescriberNpi : null }),
    emit: { portal: "provider", step: 1 },
  },

  // ── Prior Authorization ────────────────────────────────────────────
  {
    on: "SUBMIT_PA", // trigger: agent (the provider acts after an email)
    when: (d) => d.biStatus === "complete" && d.biResult === "coverage_found" && d.paStatus === "none",
    set: () => ({ paStatus: "submitted", paSubmittedAt: nowIso() }),
    emit: { portal: "provider", step: 8 },
  },
  {
    on: "APPROVE_PA",
    autoOnly: true,
    when: (d) => d.paStatus === "submitted",
    set: () => ({ paStatus: "approved", paApprovedAt: nowIso(), dispatchStatus: "pending_selection" }),
    emit: { portal: "provider", step: 9 },
  },
  {
    on: "DENY_PA",
    autoOnly: true,
    when: (d) => d.paStatus === "submitted",
    set: () => ({ paStatus: "denied" }),
    emit: { portal: "provider", step: 9 },
  },
  {
    on: "VIEW_STAGE",
    snapshot: false,
    when: (d, e) => e.stage === "PA" && d.paStatus === "submitted",
    then: {
      trigger: "agent",
      id: "pa-decision",
      after: REVEAL_MS,
      send: (_d, _e, s) => ({ type: s.content.paOutcome === "denied" ? "DENY_PA" : "APPROVE_PA" }),
    },
  },
  { on: "LEAVE_STAGE", snapshot: false, when: (_d, e) => e.stage === "PA", cancel: ["pa-decision"] },

  // ── Triage intake (patient) ────────────────────────────────────────
  // Three questions the pharmacy needs before it fills: other medications, allergies, and whether the patient wants a pharmacist
  // call. They are the patient's own taps (`patient` trigger), in this order, once the PA is approved. Inline here until a second
  // scenario needs them (CLAUDE.md rule 6). They gate nothing downstream: a patient who skips them is still filled.
  {
    id: "triage.additional_medications",
    on: "SUBMIT_ADDITIONAL_MEDICATIONS",
    scenarios: ["Fax_QS_PA_Approved"],
    when: (d) => d.paStatus === "approved" && !d.additionalMedicationsReviewed,
    set: (_d, e) => ({ additionalMedicationsReviewed: true, additionalMedications: Array.isArray(e.medications) ? (e.medications as string[]) : [] }),
    emit: { portal: "patient", step: 9 },
  },
  {
    id: "triage.allergies",
    on: "SUBMIT_ALLERGIES",
    scenarios: ["Fax_QS_PA_Approved"],
    when: (d) => d.paStatus === "approved" && !!d.additionalMedicationsReviewed && !d.allergiesReviewed,
    set: (_d, e) => ({ allergiesReviewed: true, allergies: Array.isArray(e.allergies) ? (e.allergies as string[]) : [] }),
    emit: { portal: "patient", step: 9 },
  },
  {
    id: "triage.pharmacist_consult",
    on: "ANSWER_PHARMACIST_CONSULT",
    scenarios: ["Fax_QS_PA_Approved"],
    when: (d) => d.paStatus === "approved" && !!d.allergiesReviewed && !d.pharmacistConsultAnswered,
    set: (_d, e) => ({ pharmacistConsultAnswered: true, pharmacistConsultRequested: !!e.requested }),
    emit: { portal: "patient", step: 9 },
  },

  // ── The agent's hand-off ───────────────────────────────────────────
  {
    // trigger: agent. A person tells the patient the PA is approved (the phase rail's Next, or the Trigger panel). Nothing
    // routes on it yet: it marks the hand-off from benefits investigation to triage for the rail to read.
    id: "triage.announce_pa_approved",
    on: "ANNOUNCE_PA_APPROVED",
    scenarios: ["Fax_QS_PA_Approved"],
    when: (d) => d.paStatus === "approved" && !d.paApprovalAnnounced,
    set: () => ({ paApprovalAnnounced: true }),
    emit: { portal: "crm", step: 9 },
  },

  // ── Pharmacy and fulfillment ───────────────────────────────────────
  {
    // The CRM Triage tab picks the pharmacy.
    on: "SELECT_PHARMACY",
    when: (d) => d.paStatus === "approved" && d.pharmacyStatus === "none",
    set: (_d, e) => ({ selectedPharmacy: e.pharmacy ?? null, dispatchStatus: "selected" }),
    emit: { portal: "crm", step: 5 },
  },
  {
    on: "FILL_RX",
    when: (d) => d.paStatus === "approved" && d.dispatchStatus === "selected" && d.pharmacyStatus === "none",
    set: () => ({ pharmacyStatus: "processing", dispatchStatus: "dispatched" }),
    emit: { portal: "field", step: 10 },
  },
  ...SHIPPING_RULES,

  // ── After delivery (patient) ───────────────────────────────────────
  // The patient's own taps once the medication has arrived. None has an agent or a timer behind it, and each needs only that
  // the Rx was delivered. They are independent of one another, since the delivered screen offers them side by side.
  {
    id: "adherence.first_dose_education",
    on: "VIEW_FIRST_DOSE_EDUCATION",
    scenarios: ["Fax_QS_PA_Approved"],
    when: (d) => d.pharmacyStatus === "delivered" && !d.firstDoseEducationViewed,
    set: () => ({ firstDoseEducationViewed: true }),
    emit: { portal: "patient", step: 12 },
  },
  {
    id: "adherence.articles",
    on: "VIEW_ARTICLES",
    scenarios: ["Fax_QS_PA_Approved"],
    when: (d) => d.pharmacyStatus === "delivered" && !d.articlesViewed,
    set: () => ({ articlesViewed: true }),
    emit: { portal: "patient", step: 12 },
  },
  {
    id: "adherence.refill",
    on: "REQUEST_REFILL",
    scenarios: ["Fax_QS_PA_Approved"],
    when: (d) => d.pharmacyStatus === "delivered" && !d.refillRequested,
    set: () => ({ refillRequested: true }),
    emit: { portal: "patient", step: 12 },
  },
  {
    // PLACEHOLDER step: real re-verification is not designed. This only records that the patient saw the screen.
    id: "adherence.reverification",
    on: "ACKNOWLEDGE_REVERIFICATION",
    scenarios: ["Fax_QS_PA_Approved"],
    when: (d) => d.pharmacyStatus === "delivered" && !d.reVerificationAcknowledged,
    set: () => ({ reVerificationAcknowledged: true }),
    emit: { portal: "patient", step: 12 },
  },
];
