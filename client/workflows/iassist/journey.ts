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
