import type { JourneyStep } from "@/engine/workflow/types";

/**
 * Journey steps that more than one workflow tells the same way (CLAUDE.md rule 6: extracted once a second scenario used them).
 * They are `erx` steps: the prescriber's eRx starts the case, BI and the PA run off it with no provider step, and the patient
 * re-verifies when the PA is approved. Each has its own marker. A workflow lists the ones it needs, in its own order, and may
 * spread one to reword or condition it. No drug, payer, provider, or pharmacy names: they come from the brand and the case.
 *
 * The first shipment's steps also read `dispenseLeg`, because a second shipment (Copay's Bridge) resets the order, and a step must
 * never go back from done.
 */
export const ERX_STEPS = {
  referral: { id: "referral", label: "Prescriber sends the eRx", done: (d) => d.enrollmentStatus !== "none", explainer: "The prescriber's eRx reaches the program and opens the case. The CRM texts the patient an enrollment invite and starts the benefits investigation at the same time." },
  sms: { id: "sms", label: "Patient taps the text", done: (d) => d.smsVerified, explainer: "The patient taps the invite text on their phone. That confirms the number belongs to them." },
  otp: { id: "otp", label: "One-time code", done: (d) => d.otpVerified, explainer: "The program texts a one-time code and the patient types it on the phone. This verifies their identity before consent." },
  consent: { id: "consent", label: "Consent", done: (d) => d.consentStatus === "confirmed", explainer: "The patient reviews and signs consent on the phone. That enrolls them in the program." },
  coverage: { id: "coverage", label: "Coverage determination", done: (d) => d.biStatus === "complete", explainer: "The benefits team checks the patient's coverage with the payer. The phone does not change, and a needed PA starts on its own once coverage is found." },
  pa_decision: { id: "pa_decision", label: "PA decision", done: (d) => d.paStatus === "approved" || d.paStatus === "denied", explainer: "The payer reviews the PA the program submitted from the eRx, with no step for the provider. The decision moves the case on to approval or to a cash offer." },
  approval_text: { id: "approval_text", label: "Approval text", done: (d) => d.paApprovedSmsVerified, explainer: "The program texts the patient that the PA is approved, and they tap the text to confirm it is them again." },
  approval_code: { id: "approval_code", label: "Approval code", done: (d) => d.paApprovedOtpVerified, explainer: "The patient types a second one-time code on the phone. This unlocks the pricing screen." },
  address: { id: "address", label: "Delivery address", done: (d) => d.dispenseLeg === 2 || d.dispatchStatus === "selected" || d.dispatchStatus === "dispatched", explainer: "The patient confirms where the medication should go. This is the patient's own entry on the phone." },
  ship_date: { id: "ship_date", label: "Ship date", done: (d) => d.dispenseLeg === 2 || !!d.patientShipDate, explainer: "The patient picks the day they want it delivered, and the order is ready for the CRM to send to the pharmacy." },
  dispatch: { id: "dispatch", label: "Dispatch to pharmacy", done: (d) => d.dispenseLeg === 2 || d.pharmacyStatus !== "none", explainer: "The CRM's Fulfillment team dispatches the order to the pharmacy, which begins filling it." },
  preparing: { id: "preparing", label: "Preparing medication", done: (d) => d.dispenseLeg === 2 || ["ready", "shipped", "delivered"].includes(d.pharmacyStatus), explainer: "The pharmacy fills and packs the prescription. The patient's order tracker moves to \"Preparing medication\"." },
  in_transit: { id: "in_transit", label: "In transit", done: (d) => d.dispenseLeg === 2 || d.pharmacyStatus === "shipped" || d.pharmacyStatus === "delivered", explainer: "The pharmacy ships the medication and the patient's tracker shows it is on its way." },
  delivered: { id: "delivered", label: "Delivered", done: (d) => d.dispenseLeg === 2 || d.pharmacyStatus === "delivered", explainer: "The medication arrives and the CRM marks the order delivered." },
} satisfies Record<string, JourneyStep>;
