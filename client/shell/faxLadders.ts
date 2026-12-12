/**
 * faxLadders.ts: the event lists behind the presenter's "jump to stage" menu for
 * the Standard workflow (Fax_QS_PA_Approved) and the PAP workflow (Fax_PAP_Audit
 * and PrES_PAP, which share a ladder).
 *
 * DemoShell's resetActorToStage RESETs the actor, then sends these events to land
 * on a stage. Pure (no store, no actor, no React) so the headless tests run the
 * same lists (__tests__/stageLadders.test.ts).
 *
 * BI starts when the patient consents, so no ladder sends RUN_BI. The Standard PA is
 * manual, so its ladder does send SUBMIT_PA (the provider acts after an email).
 *
 * Standard: 2 patient enrolled (BI running), 3 same, 4 BI complete and PA submitted,
 * 5 PA approved, announced, and the patient's intake answered, 6 pharmacy picked and filling, 7 shipped,
 * 8 delivered and the patient's steps after delivery taken.
 * PAP: 2 patient enrolled (BI running), 3 same, 4 BI back with no insurance and the
 * application update, income verified, 5 address, date and pharmacy,
 * 6 filling, 7 shipped, 8 delivered.
 */
import type { LadderEvent } from "./coassistLadders";
import { entryOf } from "@/workflows/standard/forks";

const ev = (type: string, portal: string, extra: Record<string, unknown> = {}): LadderEvent => ({ type, portal, ...extra });

/** The case's first event follows how it started: a faxed referral, or the HCP's enrollment on the engagement site (the `entry` fork). */
const enrolled = (entry: "fax" | "pres"): LadderEvent[] => [
  entry === "pres" ? ev("PRES_SUBMIT", "provider") : ev("REFERRAL_RECEIVED", "crm"),
  ev("INVITE", "crm"),
  ev("VERIFY_SMS", "patient"),
  ev("VERIFY_OTP", "patient"),
  ev("CONFIRM_CONSENT", "patient"),
];

/** The stage-jump labels. */
export const STANDARD_LABELS = [
  "Referral Received",
  "Patient Enrolled",
  "Benefits Investigation",
  "Prior Authorization",
  "Triage to Pharmacy",
  "Rx Processing",
  "Rx Shipped",
  "Medication Delivered",
];
export const FAX_PAP_LABELS = ["Referral Received", "Patient Enrolled", "Benefits Investigation", "PAP Enrolled", "Triage to Pharmacy", "Rx Processing", "Rx Shipped", "Medication Delivered"];

const STANDARD_PHARMACY = { name: "Accredo Health Group Inc.", address: "789 Pharma Ave", city: "Tampa", state: "FL", zip: "33602", phone: "(813) 555-5678" };
const PAP_PHARMACY = { name: "CoAssist Pharmacy", address: "2400 Sand Lake Road, Suite 200", city: "Orlando", state: "FL", zip: "32809", phone: "(800) 555-0175" };

/** Every event to send, in order, to land a RESET actor on `stage` (2 to 8). Stage 1 is the reset itself. */
export function faxStageEvents(workflow: "standard" | "pap", stage: number, choices: Record<string, string> = {}): LadderEvent[] {
  const out: LadderEvent[] = [];
  const upTo = (n: number) => stage >= n;

  if (upTo(2)) out.push(...enrolled(entryOf({ choices })));

  if (workflow === "pap") {
    if (upTo(4)) {
      out.push(
        ev("COMPLETE_BI", "crm", { result: "no_insurance" }),
        ev("SEND_PAP_SMS", "crm"),
        ev("VERIFY_PAP_SMS", "patient"),
        ev("VERIFY_PAP_OTP", "patient"),
        ev("VERIFY_INCOME", "patient"),
      );
    }
    if (upTo(5)) out.push(ev("PATIENT_SETS_ADDRESS", "patient"), ev("PATIENT_SELECTS_SHIP_DATE", "patient"), ev("SELECT_PHARMACY", "crm", { pharmacy: PAP_PHARMACY }));
    if (upTo(6)) out.push(ev("FILL_RX", "crm"));
  } else {
    if (upTo(4)) out.push(ev("COMPLETE_BI", "crm", { result: "coverage_found" }), ev("SUBMIT_PA", "provider"));
    // The approval, the agent's announcement, then the patient's three intake answers (an empty answer counts as asked).
    // The intake comes before the pharmacy so the story keeps its order: Next prompts the phone, then the CRM picks.
    if (upTo(5)) {
      out.push(
        ev("APPROVE_PA", "crm"),
        ev("ANNOUNCE_PA_APPROVED", "crm"),
        ev("SUBMIT_ADDITIONAL_MEDICATIONS", "patient", { medications: [] }),
        ev("SUBMIT_ALLERGIES", "patient", { allergies: [] }),
        ev("ANSWER_PHARMACIST_CONSULT", "patient", { requested: false }),
      );
    }
    if (upTo(6)) out.push(ev("SELECT_PHARMACY", "crm", { pharmacy: STANDARD_PHARMACY }), ev("FILL_RX", "crm"));
  }

  if (upTo(7)) out.push(ev("READY_RX", "field"), ev("SHIP_RX", "crm"));
  if (upTo(8)) out.push(ev("DELIVER_RX", "crm"));
  // Standard only: the patient's four taps after delivery.
  if (upTo(8) && workflow === "standard") {
    out.push(ev("VIEW_FIRST_DOSE_EDUCATION", "patient"), ev("VIEW_ARTICLES", "patient"), ev("REQUEST_REFILL", "patient"), ev("ACKNOWLEDGE_REVERIFICATION", "patient"));
  }
  return out;
}
