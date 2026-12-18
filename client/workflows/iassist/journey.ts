import type { JourneyPhase } from "@/engine/workflow/types";
import { ERX_STEPS as E } from "../shared/journeySteps";

/**
 * The iAssist journey (iAssist_PA_Approved): the prescriber's eRx starts the case, BI and the PA run off it with no provider step,
 * the patient re-verifies when the PA is approved, picks how to get the medication, and the order ships. Payment is its own pair
 * of steps and applies only when the patient picks self-pay: the only pick that collects payment through the app. The patient's
 * pick is read from the case's data, so those steps join the rail the moment the pick is made. Names of the drug, the payer, the
 * pharmacy, and the client stay out: they come from the brand and the case.
 */
const selfPay = (d: { pricingOption: string | null }) => d.pricingOption === "self_pay";

export const IA_PA_APPROVED_JOURNEY: JourneyPhase[] = [
  { name: "Enrollment", steps: [E.referral, E.sms, E.otp, E.consent] },
  { name: "Benefits investigation", steps: [E.coverage, E.pa_decision] },
  {
    name: "Pricing",
    steps: [
      E.approval_text,
      E.approval_code,
      { id: "pricing", label: "Pricing option", done: (d) => !!d.pricingOption, explainer: "The patient picks how to get the medication: a retail pharmacy, mail order, or self-pay. The pick sets the pharmacy for the order." },
    ],
  },
  { name: "Delivery details", steps: [E.address, E.ship_date] },
  {
    name: "Payment",
    steps: [
      { id: "pay", label: "Patient pays", done: (d) => d.cashOfferStatus === "paid", when: selfPay, explainer: "A self-pay patient pays on the phone. Nothing is charged in the demo." },
      { id: "payment_verified", label: "Payment verified", done: (d) => d.paymentVerified, when: selfPay, explainer: "The program confirms the payment cleared, which releases the order to the pharmacy." },
    ],
  },
  { name: "Fulfillment", steps: [E.dispatch, E.preparing, E.in_transit, E.delivered] },
];

/**
 * The iAssist appeal journey (iAssist_PAP): the PA is denied, an appeal starts on its own, and an approved appeal unlocks the
 * infusion. The program then picks a site of care, the patient picks an infusion date, and the order ships. There is no pricing,
 * payment, or approval text, because the PA is not approved: the appeal is what releases the order. Names of the drug, the payer,
 * the site of care, and the client stay out: they come from the brand and the case.
 */
export const IA_PAP_JOURNEY: JourneyPhase[] = [
  { name: "Enrollment", steps: [E.referral, E.sms, E.otp, E.consent] },
  {
    name: "Benefits investigation",
    steps: [E.coverage, { ...E.pa_decision, explainer: "The payer reviews the PA the program submitted from the eRx, with no step for the provider. Here it is denied, and the denial starts an appeal." }],
  },
  {
    name: "Appeal",
    steps: [
      { id: "appeal_rule", label: "Appeal rule turned on", done: (d) => d.appealRuleActive === true, explainer: "A rule built in the Rules portal files an appeal whenever a PA is denied. Turning it on moves a case that is stuck at the denial." },
      { id: "appeal_filed", label: "Appeal filed", done: (d) => d.appealStatus !== "none", explainer: "The rule files the appeal on its own after a short delay. The CRM's Appeals stage shows it filed." },
      { id: "appeal_decision", label: "Appeal decision", done: (d) => d.appealStatus === "approved", explainer: "The payer reviews the appeal after the CRM opens the Appeals stage. An approval unlocks the infusion." },
    ],
  },
  {
    name: "Infusion",
    steps: [
      { id: "site_of_care", label: "Site of care", done: (d) => d.selectedPharmacy !== null, explainer: "The CRM's Triage stage picks the facility that will give the infusion. Nothing on the patient's phone changes until it does." },
      { id: "infusion_date", label: "Infusion date", done: (d) => !!d.infusionDate, explainer: "The patient picks a date for the infusion on the phone. The facility is shown with it." },
    ],
  },
  { name: "Fulfillment", steps: [E.dispatch, E.preparing, E.in_transit, E.delivered] },
];
