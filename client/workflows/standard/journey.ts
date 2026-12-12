import type { JourneyPhase } from "@/engine/workflow/types";

/**
 * The Standard (fax) journey with what is happening behind each step. The patient's phone shows almost none of it: the payer
 * calls, CRM work and provider actions happen elsewhere. The patient view's "behind the scenes" panel reads this list, and
 * `done` is judged on the case's data, so the panel and the machine cannot disagree. The strings moved here from the
 * arx-demo-patient fork's shell-side phase nav. Names of the drug, the pharmacy, and the client stay out: they come from the
 * brand and the case.
 */
export const STANDARD_JOURNEY: JourneyPhase[] = [
  {
    name: "Point of prescription",
    steps: [
      { id: "diagnosis", label: "Diagnosis", done: () => true, explainer: "The prescriber confirms the diagnosis supports the medication. It happens entirely in the clinic, before the program is involved." },
      { id: "treatment_plan", label: "Treatment plan", done: () => true, explainer: "The care team settles on dose and duration. Also outside the program's systems, so there is nothing to track here yet." },
      {
        id: "prescription",
        label: "Prescription",
        done: (d) => d.enrollmentStatus !== "none",
        explainer: "The provider submits the prescription and referral into the CRM, which opens the case and sends the patient their enrollment invite.",
      },
    ],
  },
  {
    name: "Enrollment",
    steps: [
      { id: "referral", label: "HCP sends prescription", done: (d) => d.enrollmentStatus !== "none", explainer: "The CRM receives the referral and opens the case. This is what triggers the patient's enrollment invite text." },
      {
        id: "consent",
        label: "Consent",
        done: (d) => d.consentStatus === "confirmed",
        explainer: "The patient verifies their identity by text (phone number and one-time code), reviews and signs consent, and confirms insurance details. These are the patient's own taps on the phone.",
      },
      { id: "enrolled", label: "Patient enrolled", done: (d) => d.consentStatus === "confirmed", explainer: "Consent is what enrolls the patient. This completes the moment consent is confirmed, with no separate action." },
    ],
  },
  {
    name: "Benefits investigation",
    steps: [
      {
        id: "coverage",
        label: "Coverage determination",
        done: (d) => d.biStatus === "complete",
        explainer: "The benefits team contacts the patient's insurance carrier to confirm active coverage and plan details for the medication.",
      },
      {
        id: "prior_authorization",
        label: "Prior authorization check",
        done: (d) => d.paStatus === "approved" || d.paStatus === "denied",
        explainer: "If the payer requires prior authorization, the provider submits it after an email from the program, and the CRM tracks the payer's decision here.",
      },
      {
        id: "pa_outcome",
        label: "PA decision",
        done: (d) => d.paStatus !== "denied",
        explainer: "The payer denied the prior authorization. The Standard scenario stops here: there is no appeal, so the case does not move on to triage.",
      },
    ],
  },
  {
    name: "Triage",
    steps: [
      {
        id: "announce",
        label: "PA approval announced",
        done: (d) => !!d.paApprovalAnnounced,
        explainer: "A care team member tells the patient the PA is approved. That hand-off is what moves the patient from benefits investigation into triage.",
      },
      { id: "medications", label: "Additional medications", done: (d) => !!d.additionalMedicationsReviewed, explainer: "The patient lists any other medications they take, so the pharmacy can screen for interactions. They can also say they take none." },
      { id: "allergies", label: "Allergies", done: (d) => !!d.allergiesReviewed, explainer: "The patient records any drug or other allergies for the pharmacy's safety check, or confirms they have none." },
      {
        id: "pharmacist_consult",
        label: "Pharmacist consult",
        done: (d) => !!d.pharmacistConsultAnswered,
        explainer: "The patient is offered a chance to talk with a pharmacist before delivery. If they say yes, the pharmacy reaches out to schedule it.",
      },
      {
        id: "pharmacy",
        label: "Pharmacy selected",
        done: (d) => d.selectedPharmacy !== null,
        explainer: "The CRM's Triage tab picks the specialty pharmacy that will fill the order. Nothing on the patient's phone changes until it does.",
      },
    ],
  },
  {
    name: "Fulfillment",
    steps: [
      { id: "dispatch", label: "Dispatch to pharmacy", done: (d) => d.pharmacyStatus !== "none", explainer: "The CRM's Fulfillment team dispatches the order to the pharmacy, which begins filling it." },
      { id: "preparing", label: "Preparing medication", done: (d) => ["ready", "shipped", "delivered"].includes(d.pharmacyStatus), explainer: "The pharmacy fills and packs the prescription. The patient's order tracker moves to \"Preparing medication\"." },
      { id: "in_transit", label: "In transit", done: (d) => d.pharmacyStatus === "shipped" || d.pharmacyStatus === "delivered", explainer: "The pharmacy ships the medication and the patient's tracker shows it is on its way." },
      { id: "delivered", label: "Delivered", done: (d) => d.pharmacyStatus === "delivered", explainer: "The medication arrives and the CRM marks the order delivered, which moves the patient on to adherence." },
    ],
  },
  {
    name: "Adherence",
    steps: [
      { id: "first_dose", label: "First dose education", done: (d) => !!d.firstDoseEducationViewed, explainer: "A short video walks the patient through their first dose and what to expect." },
      { id: "ongoing_support", label: "Ongoing support", done: (d) => !!d.articlesViewed, explainer: "A couple of articles on managing side effects and staying on therapy. The program also checks in periodically to catch issues early." },
      { id: "refill", label: "Refills and monitoring", done: (d) => !!d.refillRequested, explainer: "The patient requests a refill from the app. The program also runs its own reminders and monitoring to keep the patient on therapy." },
    ],
  },
  {
    name: "Re-verification",
    steps: [
      {
        id: "monitoring",
        label: "Proactive monitoring (placeholder)",
        done: (d) => !!d.reVerificationAcknowledged,
        explainer: "Placeholder for now: the program periodically re-confirms the patient's insurance and PA are still active, so a plan change does not interrupt therapy without warning. This is not a free-drug program's eligibility re-check, which is a separate step.",
      },
    ],
  },
];
