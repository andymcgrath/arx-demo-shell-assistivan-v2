/**
 * Financial assistance, `pap` variant: BI found no coverage, so the patient applies for the free drug program. The
 * application update text goes out once BI is back, the patient verifies it, then agrees to the credit check and
 * confirms household size and income. The application is then received and waits for a CRM agent. The agent's approval
 * (`papStatus` "active") sends the patient a text with a link and a code (the same two beats the PA-approved notice
 * uses), then unlocks the appointment date, then triage to the site of care. No PA runs and no copay applies.
 *
 * Triggers (CLAUDE.md rule 11): the update text is `system`, fired after BI. The patient's steps are the patient's.
 * The approval is `agent`: the precondition is a received application, and nothing fires it on a timer.
 */
import type { IaRule } from "./shared";

const PAP = { module: "financial_assistance", props: { variant: "pap" } } as const;

export const FINANCIAL_ASSISTANCE_RULES: IaRule[] = [
  {
    // BI says no coverage. The fulfillment center stages the application update.
    id: "financial_assistance.send_update",
    on: "SEND_PAP_SMS",
    scope: PAP,
    when: (d) => d.biStatus === "complete" && d.biResult === "no_coverage" && !d.papSmsSent,
    set: () => ({ papSmsSent: true }),
    emit: { portal: "crm", step: 7 },
  },
  {
    id: "financial_assistance.verify_update_sms",
    on: "VERIFY_PAP_SMS",
    scope: PAP,
    when: (d) => d.papSmsSent && !d.papSmsVerified,
    set: () => ({ papSmsVerified: true }),
    emit: { portal: "patient", step: 7 },
  },
  {
    id: "financial_assistance.verify_update_otp",
    on: "VERIFY_PAP_OTP",
    scope: PAP,
    when: (d) => d.papSmsVerified && !d.papOtpVerified,
    set: () => ({ papOtpVerified: true }),
    emit: { portal: "patient", step: 7 },
  },
  {
    // The credit check consent and the household answers arrive together. The application is received, not approved.
    id: "financial_assistance.verify_income",
    on: "VERIFY_INCOME",
    scope: PAP,
    when: (d) => d.papOtpVerified && d.incomeStatus !== "verified",
    set: (d, e) => ({
      incomeStatus: "verified",
      creditCheckConsented: true,
      householdSize: String(e.householdSize ?? d.householdSize ?? ""),
      householdIncome: String(e.householdIncome ?? d.householdIncome ?? ""),
    }),
    emit: { portal: "crm", step: 8 },
  },
  {
    // `agent`: the CRM agent reviews the received application and approves it. The patient is told and picks a date.
    id: "financial_assistance.approve",
    on: "APPROVE_PAP",
    // The agent sends it from the CRM. The log entry below shows on the patient's side, so the source is named here.
    from: "crm",
    scope: PAP,
    when: (d) => d.incomeStatus === "verified" && d.papStatus !== "active",
    set: (d) => ({ papStatus: "active", dispatchStatus: d.dispatchStatus === "none" ? "pending_selection" : d.dispatchStatus }),
    emit: { portal: "patient", step: 8 },
  },
  {
    // The approval text. The patient taps the link, then enters the code. Same events as the PA-approved notice, which a
    // recipe with `pa_notification` handles. The free drug recipe has no PA, so this block carries them.
    id: "financial_assistance.verify_approved_sms",
    on: "VERIFY_PA_APPROVED_SMS",
    scope: PAP,
    when: (d) => d.papStatus === "active" && !d.paApprovedSmsVerified,
    set: () => ({ paApprovedSmsVerified: true }),
    emit: { portal: "patient", step: 9 },
  },
  {
    id: "financial_assistance.verify_approved_otp",
    on: "VERIFY_PA_APPROVED_OTP",
    scope: PAP,
    when: (d) => d.paApprovedSmsVerified && !d.paApprovedOtpVerified,
    set: () => ({ paApprovedOtpVerified: true }),
    emit: { portal: "patient", step: 9 },
  },
];
