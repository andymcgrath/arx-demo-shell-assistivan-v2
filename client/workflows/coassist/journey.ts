import type { JourneyPhase } from "@/engine/workflow/types";

/**
 * The CoAssist DTP journey: the prescriber's eRx starts the case, BI and the PA run off the eRx with no provider step, the
 * patient re-verifies when the PA is approved, picks how to get the medication, and the order ships. A denied PA (the `pa` fork's
 * `denied` exit) swaps the approval and pricing steps for the cash offer. Scenarios and demos pick the branch through the fork,
 * and each step's `when` reads that pick. Names of the drug, the payer, the pharmacy, and the client stay out: they come from the
 * brand and the case.
 */
const denied = (d: { choices?: Record<string, string> }) => d.choices?.pa === "denied";

export const COA_DTP_JOURNEY: JourneyPhase[] = [
  {
    name: "Enrollment",
    steps: [
      { id: "referral", label: "Prescriber sends the eRx", done: (d) => d.enrollmentStatus !== "none", explainer: "The prescriber's eRx reaches the program and opens the case. The CRM texts the patient an enrollment invite and starts the benefits investigation at the same time." },
      { id: "sms", label: "Patient taps the text", done: (d) => d.smsVerified, explainer: "The patient taps the invite text on their phone. That confirms the number belongs to them." },
      { id: "otp", label: "One-time code", done: (d) => d.otpVerified, explainer: "The program texts a one-time code and the patient types it on the phone. This verifies their identity before consent." },
      { id: "consent", label: "Consent", done: (d) => d.consentStatus === "confirmed", explainer: "The patient reviews and signs consent on the phone. That enrolls them in the program." },
    ],
  },
  {
    name: "Benefits investigation",
    steps: [
      { id: "coverage", label: "Coverage determination", done: (d) => d.biStatus === "complete", explainer: "The benefits team checks the patient's coverage with the payer. The phone does not change, and a needed PA starts on its own once coverage is found." },
      { id: "pa_decision", label: "PA decision", done: (d) => d.paStatus === "approved" || d.paStatus === "denied", explainer: "The payer reviews the PA the program submitted from the eRx, with no step for the provider. The decision moves the case on to approval or to a cash offer." },
    ],
  },
  {
    name: "Pricing",
    steps: [
      { id: "approval_text", label: "Approval text", done: (d) => d.paApprovedSmsVerified, when: (d) => !denied(d), explainer: "The program texts the patient that the PA is approved, and they tap the text to confirm it is them again." },
      { id: "approval_code", label: "Approval code", done: (d) => d.paApprovedOtpVerified, when: (d) => !denied(d), explainer: "The patient types a second one-time code on the phone. This unlocks the pricing screen." },
      { id: "pricing", label: "Pricing option", done: (d) => !!d.pricingOption, when: (d) => !denied(d), explainer: "The patient picks how to get the medication: a retail pharmacy, mail order, or self-pay. The pick sets the pharmacy for the order." },
      { id: "cash_offer", label: "Cash offer sent", done: (d) => d.cashOfferStatus !== "none", when: denied, explainer: "Insurance did not cover the medication, so the CRM sends the patient a cash price by text. The offer appears on the phone." },
      { id: "cash_paid", label: "Patient pays", done: (d) => d.cashOfferStatus === "paid", when: denied, explainer: "The patient reviews the cash offer and pays on the phone." },
      { id: "payment_verified", label: "Payment verified", done: (d) => d.paymentVerified, when: denied, explainer: "The CRM confirms the payment cleared. The phone then moves on to delivery." },
    ],
  },
  {
    name: "Delivery details",
    steps: [
      { id: "address", label: "Delivery address", done: (d) => d.dispatchStatus === "selected" || d.dispatchStatus === "dispatched", explainer: "The patient confirms where the medication should go. This is the patient's own entry on the phone." },
      { id: "ship_date", label: "Ship date", done: (d) => !!d.patientShipDate, explainer: "The patient picks the day they want it delivered, and the order is ready for the CRM to send to the pharmacy." },
    ],
  },
  {
    name: "Fulfillment",
    steps: [
      { id: "dispatch", label: "Dispatch to pharmacy", done: (d) => d.pharmacyStatus !== "none", explainer: "The CRM's Fulfillment team dispatches the order to the pharmacy, which begins filling it." },
      { id: "preparing", label: "Preparing medication", done: (d) => ["ready", "shipped", "delivered"].includes(d.pharmacyStatus), explainer: "The pharmacy fills and packs the prescription. The patient's order tracker moves to \"Preparing medication\"." },
      { id: "in_transit", label: "In transit", done: (d) => d.pharmacyStatus === "shipped" || d.pharmacyStatus === "delivered", explainer: "The pharmacy ships the medication and the patient's tracker shows it is on its way." },
      { id: "delivered", label: "Delivered", done: (d) => d.pharmacyStatus === "delivered", explainer: "The medication arrives and the CRM marks the order delivered." },
    ],
  },
];
