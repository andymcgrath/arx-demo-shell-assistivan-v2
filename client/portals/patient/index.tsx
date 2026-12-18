/**
 * Patient Portal — Shell wrapper
 *
 * Wrapped in .portal-patient so CSS variables and font are scoped to the
 * AssistRx design system without bleeding into other portals.
 *
 * StateDrivenNav is the "event harness" for this portal: it watches the
 * shared Zustand demo state and navigates to the correct patient page
 * automatically. The CRM/HUB drives the workflow; this portal reflects it.
 *
 * State → Route mapping:
 *   pharmacy_status delivered  → /medication-delivered
 *   pharmacy_status shipped    → /order-shipped
 *   pharmacy_status processing → /order-tracker
 *   pa_status denied           → /pa-denied
 *   pa_status approved         → /pa-approved
 *   pa_status submitted        → /pa-status
 *   consent_status confirmed   → /enrollment-complete
 *   enrollment_status enrolled → /consent  (awaiting consent signature)
 *   (default)                  → /         (welcome / not yet enrolled)
 */
import { useEffect, useRef } from "react";
import { useScrollTopOnChange } from "@/hooks/useScrollTopOnChange";
import { PortalRouter, Routes, Route, useNavigate, useLocation } from "@/lib/portalRouter";
import { ChatProvider, useChatContext } from "./components/ChatContext";
import ChatModal from "./components/ChatModal";
import { derivePatientRoute } from "@/engine/WorkflowEngine";
import type { FlowType } from "@/engine/types";
import { useWorkflowActor, usePersonaState } from "@/engine/WorkflowProvider";
import { useSelector } from "@xstate/react";
import { useDemoStore } from "@/store/demoStore";
import { usePatientStore } from "@/store/patientStore";
import { isSticky } from "@/engine/workflow/screens";
import { screenMapFor } from "@/workflows/screenMaps";

import { useSkin } from "@/shell/skin";

import LockScreen from "./pages/LockScreen";
import Index from "./pages/Index";
import CoverageSummary from "./pages/CoverageSummary";
import ConfirmDetails from "./pages/ConfirmDetails";
import Consent from "./pages/Consent";
import Signature from "./pages/Signature";
import UploadInsurance from "./pages/UploadInsurance";
import EnrollmentComplete from "./pages/EnrollmentComplete";
import PAStatus from "./pages/PAStatus";
import PADenied from "./pages/PADenied";
import PAApproved from "./pages/PAApproved";
import PapUpdateSms from "./pages/PapUpdateSms";
import PapUpdateOtp from "./pages/PapUpdateOtp";
import BenefitPricing from "./pages/BenefitPricing";
import CopayEnroll from "./pages/CopayEnroll";
import AssistanceChoice from "./pages/AssistanceChoice";
import PharmacySelection from "./pages/PharmacySelection";
import AdditionalMedications from "./pages/AdditionalMedications";
import Allergies from "./pages/Allergies";
import PharmacistConsult from "./pages/PharmacistConsult";
import Articles from "./pages/Articles";
import RequestRefill from "./pages/RequestRefill";
import ReVerification from "./pages/ReVerification";
import DeliveryAddress from "./pages/DeliveryAddress";
import DeliveryDate from "./pages/DeliveryDate";
import DeliveryPayment from "./pages/DeliveryPayment";
import DeliveryConfirmation from "./pages/DeliveryConfirmation";
import OrderTracker from "./pages/OrderTracker";
import OrderShipped from "./pages/OrderShipped";
import MedicationDelivered from "./pages/MedicationDelivered";
import IncomeQualification from "./pages/IncomeQualification";
import ConfirmIncome from "./pages/ConfirmIncome";
import PapIncomeVerification from "./pages/PapIncomeVerification";
import PapEnrollmentComplete from "./pages/PapEnrollmentComplete";
import PesHome from "./pages/PesHome";
import PesPapUpdateSms from "./pages/PesPapUpdateSms";
import PesAttestation from "./pages/PesAttestation";
import PesPatientInfo from "./pages/PesPatientInfo";
import PesConsent from "./pages/PesConsent";
import PesIncomeConsent from "./pages/PesIncomeConsent";
import PesIncomeSubmission from "./pages/PesIncomeSubmission";
import PesPapTerms from "./pages/PesPapTerms";
import PesConfirmation from "./pages/PesConfirmation";
import InfusionDate from "./pages/InfusionDate";
import AppointmentConfirmation from "./pages/AppointmentConfirmation";
import ProviderTransfer from "./pages/ProviderTransfer";
import PharmacyTransfer from "./pages/PharmacyTransfer";
import ApprovedContactPhysician from "./pages/ApprovedContactPhysician";
import CashOfferSms from "./pages/CashOfferSms";
import BridgeSms from "./pages/BridgeSms";
import AppealApprovedSms from "./pages/AppealApprovedSms";
import BridgeSupply from "./pages/BridgeSupply";
import ProviderTransferSms from "./pages/ProviderTransferSms";
import PapTransferSms from "./pages/PapTransferSms";
import { PHONE_SCREENS } from "./phoneScreens";
import NetworkPharmacySelection from "./pages/NetworkPharmacySelection";
import PharmacySelectionConfirmation from "./pages/PharmacySelectionConfirmation";
import { scenarioFacts } from "@/workflows/scenarioFacts";
import { audienceOf } from "@/workflows/coassist/forks";
import PesSite from "@/portals/web/pes/PesSite";


/** True when the patient should stay on this screen. Each workflow marks its `sticky` screens in workflows/<name>/screens.ts. */
function isStaying(flowType: FlowType, path: string): boolean {
  const map = screenMapFor(flowType);
  return map ? isSticky(map, flowType, path) : false;
}

/** Watches actor state and navigates the patient portal accordingly */
function StateDrivenNav() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const pathnameRef = useRef(pathname);

  useEffect(() => {
    pathnameRef.current = pathname;
  });

  const actor = useWorkflowActor();

  const targetRoute = useSelector(
    actor,
    (snapshot) => derivePatientRoute(snapshot.context)
  );

  // Reset All bumps this on every resetDemo() call. A bump means the operator
  // just reset the workflow to its starting stage, and the portal must snap
  // back to the correct screen even if it's currently sitting on a page that
  // the delivery-flow guard below would normally leave alone.
  const resetNonce = useDemoStore((s) => s.resetNonce);
  const lastResetNonceRef = useRef(resetNonce);

  // Undo also overrides the sticky-screen guard. Without it the patient stays on a screen the
  // machine has stepped back from (for example Payment after the price choice is undone).
  const undoNonce = useDemoStore((s) => s.undoNonce);
  const lastUndoNonceRef = useRef(undoNonce);

  // The denied-PA Bridge ships twice. When the second shipment starts, the order resets and the patient confirms the address
  // and date again, but the tracker screens are sticky. The start of the second shipment moves the patient on anyway.
  // The shell fired a step from outside the phone (the Trigger panel, the rail's Next). Like an undo, the patient did not cause it,
  // so the sticky-screen guard does not apply. Without it the rail moves on while the phone stays frozen on a tapped-onto screen.
  const forceNavNonce = useDemoStore((s) => s.forceNavNonce);
  const lastForceNavNonceRef = useRef(forceNavNonce);

  const dispenseLeg = useSelector(actor, (snapshot) => snapshot.context.workflowData.dispenseLeg);
  const lastLegRef = useRef(dispenseLeg);

  useEffect(() => {
    const legStarted = dispenseLeg !== lastLegRef.current;
    lastLegRef.current = dispenseLeg;
    const isUndo = undoNonce !== lastUndoNonceRef.current;
    lastUndoNonceRef.current = undoNonce;
    const isForced = forceNavNonce !== lastForceNavNonceRef.current;
    lastForceNavNonceRef.current = forceNavNonce;
    const isReset = resetNonce !== lastResetNonceRef.current || isUndo;
    lastResetNonceRef.current = resetNonce;

    // Compare against actual current path, not last-navigated-by-this-hook,
    // so the portal stays in sync even if the user navigated manually within it
    if (pathnameRef.current === targetRoute) return;

    // Don't interrupt delivery/order flows — user may have manually navigated.
    // A reset overrides this: the screen must always land on the correct step.
    const data = actor.getSnapshot().context.workflowData;
    if (!isReset && !isForced && !legStarted && isStaying(data.flowType, pathnameRef.current)) return;

    // A Reset or an Undo starts the history again. Any other move adds an entry, so Back returns to the screen before.
    navigate(targetRoute, isReset ? { reset: true } : undefined);
  }, [targetRoute, navigate, resetNonce, undoNonce, forceNavNonce, dispenseLeg, actor]);

  return null;
}


function PatientRoutes() {
  const { Header, Footer, SMSMessage, OTPVerification, PaApprovedSms, PaApprovedOtp } = useSkin();
  const ctx = useChatContext();
  // The screens read the active product while they render. This re-renders them when the HCP's pick changes.
  usePatientStore((s) => s.drugName);
  const { pathname } = useLocation();
  const { workflowData } = usePersonaState('patient');

  // WF5 (PrES_PAP) is the one flow rendered as a plain (tall, scrollable)
  // web page rather than inside the fixed-height iPhone mockup (see
  // DemoShell.tsx's Panel) — its outer wrapper needs min-h-full instead of
  // h-full so it can actually grow past one viewport's height. h-full
  // (height: 100%) caps this div to DemoShell's wide-pane height no matter
  // how tall the real page content is, which was forcing Footer to dock at
  // that fixed height and overlap/truncate whatever card content didn't
  // fit — see PatientPortal's matching root-div fix below. Every other
  // flow keeps h-full unchanged (their phone-mockup ancestor is a fixed,
  // overflow:hidden box either way, so min-h-full wouldn't help them and
  // risks changing behavior that already works for those flows).
  const isWideFlow = scenarioFacts(workflowData.flowType).isWideFlow;

  // Show header and footer starting from phone verification onwards
  // (not for lock-screen and sms-message which should feel like a phone).
  // /pes-pap-update-sms (WF5) joins this list too — DemoShell.tsx's Panel
  // renders it inside the real iPhone-mockup frame (see
  // showPesPapUpdateSmsPhone there), so it needs to feel like a phone
  // screen the same way, with no CoAssist web chrome around it.
  // /appointment-confirmation (iAssist_PAP/WF5 only) is the same "doctor's
  // office text message" pattern as /sms-message — it was left out of this
  // list originally, which is why it rendered sandwiched between the white
  // Header/Footer instead of full-screen black like every other SMS-bubble
  // screen (AppointmentConfirmation.tsx).
  const showHeaderFooter = !PHONE_SCREENS.has(pathname);

  const rootRef = useRef<HTMLDivElement>(null);
  useScrollTopOnChange(rootRef, pathname);

  return (
    <div ref={rootRef} className={`flex flex-col ${isWideFlow ? "min-h-full" : "h-full"}`}>
      {showHeaderFooter && <Header />}
      <div className="flex-1 overflow-x-hidden">
        <StateDrivenNav />
        <Routes>
          <Route path="/lock-screen"          element={<LockScreen />} />
          <Route path="/sms-message"           element={<SMSMessage />} />
          <Route path="/otp-verification"      element={<OTPVerification />} />
          <Route path="/"                      element={<Index />} />
          <Route path="/confirm-details"       element={<ConfirmDetails />} />
          <Route path="/coverage-summary"      element={<CoverageSummary />} />
          <Route path="/confirm-income"        element={<ConfirmIncome />} />
          <Route path="/consent"               element={<Consent />} />
          <Route path="/signature"             element={<Signature />} />
          <Route path="/upload-insurance"      element={<UploadInsurance />} />
          <Route path="/enrollment-complete"   element={<EnrollmentComplete />} />
          <Route path="/pa-status"             element={<PAStatus />} />
          <Route path="/pa-denied"             element={<PADenied />} />
          <Route path="/pa-approved"           element={<PAApproved />} />
          <Route path="/pa-approved-sms"       element={<PaApprovedSms />} />
          <Route path="/pa-approved-otp"       element={<PaApprovedOtp />} />
          <Route path="/pap-update-sms"        element={<PapUpdateSms />} />
          <Route path="/pap-update-otp"        element={<PapUpdateOtp />} />
          <Route path="/benefit-pricing"       element={<BenefitPricing />} />
          <Route path="/copay-enroll"          element={<CopayEnroll />} />
          <Route path="/assistance-choice"     element={<AssistanceChoice />} />
          <Route path="/pharmacy-selection"     element={<PharmacySelection />} />
          <Route path="/additional-medications" element={<AdditionalMedications />} />
          <Route path="/allergies"             element={<Allergies />} />
          <Route path="/pharmacist-consult"    element={<PharmacistConsult />} />
          <Route path="/delivery-address"      element={<DeliveryAddress />} />
          <Route path="/delivery-date"         element={<DeliveryDate />} />
          <Route path="/delivery-payment"      element={<DeliveryPayment />} />
          <Route path="/delivery-confirmation" element={<DeliveryConfirmation />} />
          <Route path="/order-tracker"         element={<OrderTracker />} />
          <Route path="/order-shipped"         element={<OrderShipped />} />
          <Route path="/medication-delivered"  element={<MedicationDelivered />} />
          <Route path="/articles"              element={<Articles />} />
          <Route path="/request-refill"        element={<RequestRefill />} />
          <Route path="/reverification"        element={<ReVerification />} />
          <Route path="/income-qualification"      element={<IncomeQualification />} />
          <Route path="/pap-income-verification"  element={<PapIncomeVerification />} />
          <Route path="/pap-enrollment-complete"  element={<PapEnrollmentComplete />} />
          <Route path="/pes-home"               element={<PesHome />} />
          <Route path="/pes-pap-update-sms"     element={<PesPapUpdateSms />} />
          <Route path="/pes-attestation"        element={<PesAttestation />} />
          <Route path="/pes-patient-info"       element={<PesPatientInfo />} />
          <Route path="/pes-consent"            element={<PesConsent />} />
          <Route path="/pes-income-consent"     element={<PesIncomeConsent />} />
          <Route path="/pes-income-submission"  element={<PesIncomeSubmission />} />
          <Route path="/pes-pap-terms"          element={<PesPapTerms />} />
          <Route path="/pes-confirmation"       element={<PesConfirmation />} />
          <Route path="/infusion-date"          element={<InfusionDate />} />
          <Route path="/appointment-confirmation" element={<AppointmentConfirmation />} />
          <Route path="/provider-transfer"    element={<ProviderTransfer />} />
          <Route path="/pharmacy-transfer"        element={<PharmacyTransfer />} />
          <Route path="/approved-contact-physician" element={<ApprovedContactPhysician />} />
          <Route path="/cash-offer-sms"           element={<CashOfferSms />} />
          <Route path="/bridge-sms"               element={<BridgeSms />} />
          <Route path="/appeal-approved-sms"      element={<AppealApprovedSms />} />
          <Route path="/bridge-supply"            element={<BridgeSupply />} />
          <Route path="/provider-transfer-sms"         element={<ProviderTransferSms />} />
          <Route path="/pap-transfer-sms"              element={<PapTransferSms />} />
          <Route path="/network-pharmacy-selection" element={<NetworkPharmacySelection />} />
          <Route path="/pharmacy-selection-confirmation" element={<PharmacySelectionConfirmation />} />
        </Routes>
        {ctx?.chatOpen && <ChatModal onClose={ctx.closeChat} />}
      </div>
      {showHeaderFooter && <Footer />}
    </div>
  );
}

export default function PatientPortal() {
  const actor = useWorkflowActor();
  const { workflowData } = usePersonaState("patient");
  const resetNonce = useDemoStore((s) => s.resetNonce);
  // PES, patient start: the patient's own site opens the case. Once the agent sends the application update, the PES pages take over.
  if (scenarioFacts(workflowData.flowType).isPesSite && audienceOf(workflowData) === "patient" && !workflowData.papSmsSent) {
    return <PesSite key={resetNonce} />;
  }
  const initialPath = derivePatientRoute(actor.getSnapshot().context);
  // Mirrors PatientRoutes' own isWideFlow check just below — this outer
  // root div needs the same min-h-full-instead-of-h-full treatment for WF5,
  // otherwise this box caps back to one viewport height one level higher up
  // and the fix inside PatientRoutes never gets the chance to matter.
  const isWideFlow = scenarioFacts(actor.getSnapshot().context.workflowData.flowType).isWideFlow;
  return (
    <div className={`portal-patient flex flex-col ${isWideFlow ? "min-h-full" : "h-full"}`}>
      <PortalRouter initialPath={initialPath}>
        <ChatProvider>
          <PatientRoutes />
        </ChatProvider>
      </PortalRouter>
    </div>
  );
}
