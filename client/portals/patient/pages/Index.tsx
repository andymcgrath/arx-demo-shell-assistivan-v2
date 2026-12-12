import WelcomeCard from "@/portals/patient/components/home/WelcomeCard";
import PapNoInsuranceCard from "@/portals/patient/components/home/PapNoInsuranceCard";
import BiTracker from "@/portals/patient/components/home/BiTracker";
import InfoCard from "@/portals/patient/components/home/InfoCard";
import PrescriptionsSection from "@/portals/patient/components/home/PrescriptionsSection";
import SuggestedSection from "@/portals/patient/components/home/SuggestedSection";
import { usePersonaState } from "@/engine/WorkflowProvider";
import { scenarioHasModule } from "@/workflows/scenarios";
import { scenarioFacts } from "@/workflows/scenarioFacts";

export default function Index() {
  const { workflowData } = usePersonaState('patient');
  const welcomeDismissed = workflowData.welcomeDismissed;
  const enrollmentAcknowledged = workflowData.enrollmentAcknowledged;
  // Gate on enrollmentStatus (not flowType) so this doesn't need a
  // per-flow exclusion list. Once a case has actually started (CRM/iAssist
  // dispatches REFERRAL_RECEIVED — enrollmentStatus flips to 'enrolled' immediately,
  // ahead of the patient ever touching SMS/OTP/consent), the Welcome Card
  // no longer applies even if the patient later lands back on Home before
  // welcomeDismissed/enrollmentAcknowledged catch up (e.g. iAssist's
  // REFERRAL_RECEIVED-triggered auto BI-complete/PA-submit can advance the case to a
  // state where derivePatientRoute sends the patient back to "/" before
  // they've dismissed Welcome or finished consent — this previously showed
  // a stale Welcome Card here for CoA_DTP too, worked around with a
  // flowType check; this condition covers that case generally instead).
  const caseStarted = workflowData.enrollmentStatus !== 'none';
  // Fax_PAP_Audit (WF2) only: BI came back no_insurance and the patient just
  // verified the Application Update code, but hasn't tapped "Enroll" into
  // the Patient Assistance Program yet — see WorkflowEngine.ts's
  // Fax_PAP_Audit branch (incomeStatus 'none' routes here specifically for
  // this reason) and PapNoInsuranceCard's own header comment.
  // A CoAssist scenario with the income_qualification module (the free drug program) shows it after BI finds no coverage.
  const showPapNoInsuranceCard =
    ((scenarioFacts(workflowData.flowType).isFaxPap && workflowData.biResult === 'no_insurance') ||
      (scenarioHasModule(workflowData.flowType, 'income_qualification') && workflowData.biResult === 'no_coverage')) &&
    workflowData.papOtpVerified &&
    workflowData.incomeStatus === 'none';

  return (
    <main className="flex-grow">
        <div className="max-w-lg mx-auto px-4 pt-5 pb-6 space-y-5">
          {/* Pendo Placeholder - Welcome Card */}
          <div className="hidden" data-pendo-id="home-welcome-card" title="Pendo: Welcome Card" />
          {!welcomeDismissed && !enrollmentAcknowledged && !caseStarted && <WelcomeCard />}

          {showPapNoInsuranceCard && <PapNoInsuranceCard />}

          {/* Standard (fax) only: what BI and the PA are checking, while they run. It draws nothing once the PA is approved. */}
          {scenarioFacts(workflowData.flowType).isStandardFaxPa && <BiTracker />}

          {/* Pendo Placeholder - Info Card */}
          <div className="hidden" data-pendo-id="home-info-card" title="Pendo: CoAssist Info Card" />
          <InfoCard />

          {/* Pendo Placeholder - Prescriptions */}
          <div className="hidden" data-pendo-id="home-prescriptions" title="Pendo: Prescriptions Section" />
          <PrescriptionsSection />

          {/* Pendo Placeholder - Suggested */}
          <div className="hidden" data-pendo-id="home-suggested" title="Pendo: Suggested for You Section" />
          <SuggestedSection />
        </div>
    </main>
  );
}
