import type { JourneyPhase } from "@/engine/workflow/types";

/**
 * The CoAssist DTP journey: the prescriber's eRx starts the case, BI and the PA run off the eRx with no provider step, the
 * patient re-verifies when the PA is approved, picks how to get the medication, and the order ships. A denied PA (the `pa` fork's
 * `denied` exit) swaps the approval and pricing steps for the cash offer. Scenarios and demos pick the branch through the fork,
 * and each step's `when` reads that pick. Names of the drug, the payer, the pharmacy, and the client stay out: they come from the
 * brand and the case. A second shipment (Copay's Bridge) resets the order, so the first shipment's steps also read `dispenseLeg`: a
 * step never goes back from done.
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
      { id: "address", label: "Delivery address", done: (d) => d.dispenseLeg === 2 || d.dispatchStatus === "selected" || d.dispatchStatus === "dispatched", explainer: "The patient confirms where the medication should go. This is the patient's own entry on the phone." },
      { id: "ship_date", label: "Ship date", done: (d) => d.dispenseLeg === 2 || !!d.patientShipDate, explainer: "The patient picks the day they want it delivered, and the order is ready for the CRM to send to the pharmacy." },
    ],
  },
  {
    name: "Fulfillment",
    steps: [
      { id: "dispatch", label: "Dispatch to pharmacy", done: (d) => d.dispenseLeg === 2 || d.pharmacyStatus !== "none", explainer: "The CRM's Fulfillment team dispatches the order to the pharmacy, which begins filling it." },
      { id: "preparing", label: "Preparing medication", done: (d) => d.dispenseLeg === 2 || ["ready", "shipped", "delivered"].includes(d.pharmacyStatus), explainer: "The pharmacy fills and packs the prescription. The patient's order tracker moves to \"Preparing medication\"." },
      { id: "in_transit", label: "In transit", done: (d) => d.dispenseLeg === 2 || d.pharmacyStatus === "shipped" || d.pharmacyStatus === "delivered", explainer: "The pharmacy ships the medication and the patient's tracker shows it is on its way." },
      { id: "delivered", label: "Delivered", done: (d) => d.dispenseLeg === 2 || d.pharmacyStatus === "delivered", explainer: "The medication arrives and the CRM marks the order delivered." },
    ],
  },
];


/**
 * The CoAssist Copay journey. The plain path is DTP's, with the pricing step worded for the copay program. The patient enrolls in
 * the copay program on the pricing screen or goes straight to a pick, so enrolling has no step of its own there.
 *
 * The Bridge demo (a denied PA with an `appeal` fork pick, run by the demo's own recipe) swaps the cash offer for the program's
 * free supply: the provider submits the PA after an email, the denial starts the appeal and the Bridge text, and an approved appeal
 * starts a second shipment. Its steps read the fork picks (`pa` denied and an `appeal` pick), because the demo's recipe is not
 * in the case's data. The signature and insurance steps belong to the same demo's recipe, so they ride the same condition.
 */
const bridge = (d: { choices?: Record<string, string> }) => d.choices?.pa === "denied" && !!d.choices?.appeal;
const plainDenied = (d: { choices?: Record<string, string> }) => denied(d) && !bridge(d);
const secondShipment = (d: { choices?: Record<string, string> }) => bridge(d) && d.choices?.appeal !== "denied";
const stepOf = (id: string) => COA_DTP_JOURNEY.flatMap((p) => p.steps).find((s) => s.id === id)!;
const phaseOf = (name: string) => COA_DTP_JOURNEY.find((p) => p.name === name)!;
const mark = (id: string, when: (d: any) => boolean) => ({ ...stepOf(id), when });

export const COA_COPAY_JOURNEY: JourneyPhase[] = [
  {
    name: "Enrollment",
    steps: [
      stepOf("referral"),
      stepOf("sms"),
      stepOf("otp"),
      { id: "signature", label: "Signature", done: (d) => d.signatureCaptured === true, when: bridge, explainer: "The patient signs on the phone. The signature goes on the case for the consent form." },
      { id: "insurance_card", label: "Insurance card", done: (d) => d.insuranceUploaded === true, when: bridge, explainer: "The patient photographs their insurance card and uploads it on the phone, so the benefits team has it for coverage." },
      stepOf("consent"),
    ],
  },
  {
    name: "Benefits investigation",
    steps: [
      stepOf("coverage"),
      { id: "pa_form_opened", label: "Provider opens the PA form", done: (d) => d.paFormStatus !== "none" && d.paFormStatus !== "sent", when: bridge, explainer: "When coverage is found, the program emails the provider a secure link to a prefilled PA form. The provider opens it in the provider portal. Nothing changes on the phone." },
      { id: "pa_form_verified", label: "Provider verifies", done: (d) => d.prescriberVerified, when: bridge, explainer: "The provider confirms who they are with their NPI and PIN before the form opens." },
      { id: "pa_form_submitted", label: "Provider submits the form", done: (d) => d.paStatus !== "none", when: bridge, explainer: "The provider reviews the prefilled form and submits it. The submission starts the PA, and the CRM tracks the payer's decision." },
      stepOf("pa_decision"),
    ],
  },
  {
    name: "Pricing",
    steps: [
      mark("approval_text", (d) => !denied(d)),
      mark("approval_code", (d) => !denied(d)),
      {
        ...stepOf("pricing"),
        label: "Copay and pricing",
        when: (d) => !denied(d),
        explainer: "The patient can enroll in the copay program for a reduced price, then picks retail or mail order. The pick sets the pharmacy for the order.",
      },
      mark("cash_offer", plainDenied),
      mark("cash_paid", plainDenied),
      mark("payment_verified", plainDenied),
    ],
  },
  {
    name: "Bridge supply",
    steps: [
      { id: "appeal_filed", label: "Appeal filed", done: (d) => d.appealStatus !== "none", when: bridge, explainer: "The denial starts an appeal on its own. The CRM's Appeals stage shows it filed." },
      { id: "bridge_text", label: "Bridge text sent", done: (d) => d.bridgeStatus !== undefined, when: bridge, explainer: "The program texts the patient that a free supply is on its way while the appeal runs. The Bridge pharmacy is set on the case." },
      { id: "bridge_verified", label: "Bridge text confirmed", done: (d) => d.bridgeStatus === "active", when: bridge, explainer: "The patient taps the text to accept the free supply." },
      { id: "bridge_copay", label: "Copay at no cost", done: (d) => d.copayEnrolled, when: bridge, explainer: "The patient confirms the copay program on the phone. The Bridge supply costs them nothing." },
    ],
  },
  { ...phaseOf("Delivery details") },
  { ...phaseOf("Fulfillment") },
  {
    name: "Appeal",
    steps: [
      {
        id: "appeal_decision",
        label: "Appeal decision",
        done: (d) => d.appealStatus === "approved" || d.appealStatus === "denied",
        when: bridge,
        explainer: "The payer decides the appeal after the CRM opens the Appeals stage. An approval hands the case to the commercial pharmacy. A denial leaves the patient on the Bridge.",
      },
    ],
  },
  {
    name: "Second shipment",
    steps: [
      { id: "second_start", label: "Second shipment starts", done: (d) => d.dispenseLeg === 2, when: secondShipment, explainer: "Once the appeal is approved and the first shipment has arrived, the order resets for the commercial pharmacy and the patient is asked for a delivery address again." },
      { id: "second_address", label: "Delivery address", done: (d) => d.dispenseLeg === 2 && (d.dispatchStatus === "selected" || d.dispatchStatus === "dispatched"), when: secondShipment, explainer: "The patient confirms where the second shipment should go." },
      { id: "second_date", label: "Ship date", done: (d) => d.dispenseLeg === 2 && !!d.patientShipDate, when: secondShipment, explainer: "The patient picks a new delivery day for the second shipment." },
      { id: "second_dispatch", label: "Dispatch to pharmacy", done: (d) => d.dispenseLeg === 2 && d.pharmacyStatus !== "none", when: secondShipment, explainer: "The CRM dispatches the second order to the commercial pharmacy." },
      { id: "second_preparing", label: "Preparing medication", done: (d) => d.dispenseLeg === 2 && ["ready", "shipped", "delivered"].includes(d.pharmacyStatus), when: secondShipment, explainer: "The commercial pharmacy fills and packs the order, and the tracker shows it." },
      { id: "second_transit", label: "In transit", done: (d) => d.dispenseLeg === 2 && (d.pharmacyStatus === "shipped" || d.pharmacyStatus === "delivered"), when: secondShipment, explainer: "The pharmacy ships the second order and the tracker shows it on its way." },
      { id: "second_delivered", label: "Delivered", done: (d) => d.dispenseLeg === 2 && d.pharmacyStatus === "delivered", when: secondShipment, explainer: "The second order arrives and the CRM marks it delivered." },
    ],
  },
];
