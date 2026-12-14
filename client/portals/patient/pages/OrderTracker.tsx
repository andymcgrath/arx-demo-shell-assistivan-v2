import { ChevronRight, Check } from "lucide-react";
import { useNavigate } from "@/lib/portalRouter";
import { usePersonaState } from "@/engine/WorkflowProvider";
import { daysFromToday } from "@/lib/relativeDate";
import { PROGRAM } from "@/portals/patient/config/branding";
import { scenarioFacts } from "@/workflows/scenarioFacts";
import { useBridge } from "@/hooks/useBridge";
const ORDER_NUMBER = "428046573";
const ORDER_DATE = daysFromToday(-4);

type StepStatus = "done" | "active" | "pending";
type StepDef = { n: number; label: string; sub: string | null; status: StepStatus };

function StepIcon({ n, status }: { n: number; status: StepStatus }) {
  if (status === "done") return (
    <div className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 bg-arx-step-done">
      <Check className="w-5 h-5 text-arx-white" strokeWidth={3} />
    </div>
  );
  if (status === "active") return (
    <div className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 font-bold text-base bg-arx-marker text-arx-on-marker">
      <span className="text-arx-on-marker font-bold">{n}</span>
    </div>
  );
  return (
    <div className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 font-semibold text-base border-2 border-arx-borders text-arx-inactive bg-arx-white">
      {n}
    </div>
  );
}

function StepRow({ step, onClick }: { step: StepDef; onClick?: () => void }) {
  const isActive = step.status === "active";
  return (
    <button
      onClick={onClick}
      className={`w-full flex items-center gap-4 px-4 py-4 rounded-2xl text-left transition-colors ${isActive ? "bg-arx-step-row" : "bg-arx-white border border-arx-borders"}`}
    >
      <StepIcon n={step.n} status={step.status} />
      <div className="flex-1 min-w-0">
        <p className={`font-semibold text-sm ${isActive ? "text-arx-on-step-row" : "text-arx-slate"}`}>{step.label}</p>
        {step.sub && <p className={`text-xs mt-0.5 ${isActive ? "text-arx-on-step-row/75" : "text-arx-body-copy"}`}>{step.sub}</p>}
      </div>
      <ChevronRight className={`w-4 h-4 flex-shrink-0 ${isActive ? "text-arx-on-step-row/70" : "text-arx-borders"}`} />
    </button>
  );
}

function buildSteps(workflowStep: number, pharmacyStatus: string, placed: string = ORDER_DATE, delivered: string = ORDER_DATE): StepDef[] {
  const steps: StepDef[] = [
    { n: 1, label: "Order received",       sub: placed,      status: "pending" },
    { n: 2, label: "Routing to pharmacy",  sub: null,         status: "pending" },
    { n: 3, label: "Preparing medication", sub: null,         status: "pending" },
    { n: 4, label: "In transit",           sub: null,         status: "pending" },
    { n: 5, label: "Delivered",            sub: null,         status: "pending" },
  ];

  // Order received is always at least active —
  // the patient is on this screen because they
  // completed the delivery form.
  // It becomes done once the CRM dispatches.
  if (pharmacyStatus === "none") {
    steps[0].status = "active";
  } else {
    steps[0].status = "done";
  }

  // Routing to pharmacy is active when processing
  if (pharmacyStatus === "processing") {
    steps[1].status = "active";
  } else if (pharmacyStatus !== "none") {
    steps[1].status = "done";
  }

  // Preparing medication is active when ready
  if (pharmacyStatus === "ready") {
    steps[2].status = "active";
  } else if (pharmacyStatus !== "none" && pharmacyStatus !== "processing") {
    steps[2].status = "done";
  }

  // In transit is active when shipped
  if (pharmacyStatus === "shipped") {
    steps[3].status = "active";
  }
  if (pharmacyStatus === "delivered") {
    steps[3].status = "done";
  }

  // Delivered is done when delivered
  if (pharmacyStatus === "delivered") {
    steps[4].status = "done";
    steps[4].sub = delivered;
  }

  return steps;
}

// CoA_Copay's Retail AND Mail Order paths (pricingOption === "retail" or
// "mail_order" — see isCopayRetailFlow in crm/pages/Index.tsx /
// DemoShell.tsx, broadened to cover both despite the name). Both are filled
// outside AssistRx's own dispensing pipeline (see coaCopay.ts and this
// flow's CRM stage list, which drops Pharmacy Status/PS-14278 entirely) —
// pharmacyStatus never advances past "processing" here, since there's no
// Pharmacy Status tab left to move it further. The default 5-step shipping
// tracker below (buildSteps) would get stuck forever on "Routing to
// pharmacy," and its "In transit"/"Delivered" steps don't describe either
// path anyway (in-person pickup for Retail, "the pharmacy still handles it
// from here" for Mail Order). This is a 2-step version instead: "Routing to
// pharmacy" while HUB staff haven't dispatched yet, "Received by pharmacy"
// the moment they click "Triage to Pharmacy" (FILL_RX) — both flip to
// done together, since that one click is this path's entire fulfillment
// step (matching TP-14277's own "Complete" the instant dispatchStatus is
// "dispatched," see crm/pages/Index.tsx's tpStage).
function buildRetailPharmacySteps(pharmacyStatus: string): StepDef[] {
  const dispatched = pharmacyStatus !== "none";
  return [
    { n: 1, label: "Routing to pharmacy", sub: null, status: dispatched ? "done" : "active" },
    { n: 2, label: "Received by pharmacy", sub: dispatched ? ORDER_DATE : null, status: dispatched ? "done" : "pending" },
  ];
}

function RetailPharmacyTracker({ selectedPharmacyName, isMailOrder }: { selectedPharmacyName: string | null; isMailOrder: boolean }) {
  const navigate = useNavigate();
  const { workflowData } = usePersonaState('patient');
  const pharmacyStatus = workflowData.pharmacyStatus;
  const steps = buildRetailPharmacySteps(pharmacyStatus);
  const received = pharmacyStatus !== "none";
  return (
    <main className="flex-grow pt-5 pb-8">
      <div className="max-w-lg mx-auto px-4 space-y-5">
        <div className="bg-arx-white rounded-2xl shadow-sm p-5 border border-arx-borders">
          <div className="flex items-start justify-between gap-3 mb-3">
            <h2 className="text-xl font-bold leading-snug text-arx-slate">
              {received
                ? (isMailOrder ? "Your prescription has been received at the pharmacy" : "Your prescription is ready at the pharmacy")
                : "Your prescription is being routed to your pharmacy"}
            </h2>
            <div className="flex-shrink-0 w-12 h-12 rounded-xl flex items-center justify-center bg-arx-tile">
              <span className="text-lg font-bold text-arx-on-tile">Rx</span>
            </div>
          </div>
          <p className="text-sm mb-0.5 text-arx-slate">Order <span className="font-bold">#{ORDER_NUMBER}</span></p>
          <p className="text-sm mb-4 text-arx-slate">Placed on <span className="font-bold">{ORDER_DATE}</span></p>
          <p className="text-sm leading-relaxed text-arx-body-copy">
            {received
              ? (isMailOrder
                ? `Your prescription has been received at ${selectedPharmacyName ?? "your mail-order pharmacy"}. It will ship directly to your delivery address.`
                : `Your prescription has been received at ${selectedPharmacyName ?? "your selected pharmacy"}. Visit anytime during business hours to pick it up.`)
              : (isMailOrder
                ? `We're routing your prescription to ${selectedPharmacyName ?? "your mail-order pharmacy"}, which will fill and ship your medication. We'll update this tracker once it's received.`
                : `We're routing your prescription to ${selectedPharmacyName ?? "your selected pharmacy"}. We'll update this tracker once it's ready for pickup.`)}
          </p>
        </div>

        <section>
          <div className="flex items-center gap-2 mb-3">
            <span className="w-2.5 h-2.5 rounded-full bg-arx-primary inline-block" />
            <h3 className="font-semibold text-sm text-arx-link">{PROGRAM.name} pharmacy status</h3>
          </div>
          <div className="space-y-2">
            {steps.map(step => (
              <StepRow
                key={step.n}
                step={step}
                onClick={step.n === 2 && step.status === "done" ? () => navigate("/medication-delivered") : undefined}
              />
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}

export default function OrderTracker() {
  const navigate = useNavigate();
  const { workflowData } = usePersonaState('patient');
  const pharmacyStatus = workflowData.pharmacyStatus;
  const paStatus = workflowData.paStatus;
  // Every hook runs before the early returns below. A case that flips between the retail tracker and this one (a Reset, a demo
  // switch) would otherwise change the hook count and crash the page.
  const bridge = useBridge();

  if (scenarioFacts(workflowData.flowType).hasCopayFork &&
      (workflowData.pricingOption === "retail" || workflowData.pricingOption === "mail_order")) {
    return (
      <RetailPharmacyTracker
        selectedPharmacyName={workflowData.selectedPharmacy?.name ?? null}
        isMailOrder={workflowData.pricingOption === "mail_order"}
      />
    );
  }

  // CoA_Coverage Scenario 1 (pharmacy covered, medical not) — mirrors CoA_Copay's
  // Retail path exactly (confirmed design decision), including this same
  // 2-step tracker: fulfillment happens outside AssistRx's own pipeline (see
  // crm/components/TriageDetail.tsx's coverageRetailPick, which drops the Pharmacy Status
  // stage the same way isCopayRetailFlow does), so the default 5-step
  // shipping tracker below would get stuck forever on "Routing to pharmacy."
  if (scenarioFacts(workflowData.flowType).isCoverageScenario &&
      workflowData.pharmacyBenefitStatus === "covered" &&
      workflowData.medicalBenefitStatus !== "covered" &&
      workflowData.pricingOption === "retail") {
    return (
      <RetailPharmacyTracker
        selectedPharmacyName={workflowData.selectedPharmacy?.name ?? null}
        isMailOrder={false}
      />
    );
  }

  // The denied-PA Bridge places each shipment today (the case is not four days old when the patient picks the date), and it
  // ships twice. The second shipment is a new order from the commercial pharmacy.
  const secondShipment = bridge && workflowData.dispenseLeg === 2;
  const today = daysFromToday(0);
  const steps = bridge ? buildSteps(0, pharmacyStatus, today, today) : buildSteps(0, pharmacyStatus);
  const orderDate = bridge ? today : ORDER_DATE;
  return (
    <main className="flex-grow pt-5 pb-8">
        <div className="max-w-lg mx-auto px-4 space-y-5">
          <div className="bg-arx-white rounded-2xl shadow-sm p-5 border border-arx-borders">
            <div className="flex items-start justify-between gap-3 mb-3">
              <h2 className="text-xl font-bold leading-snug text-arx-slate">
                {secondShipment ? "Your second shipment is being processed" : "Your first fill order is being processed"}
              </h2>
              <div className="flex-shrink-0 w-12 h-12 rounded-xl flex items-center justify-center bg-arx-tile">
                <span className="text-lg font-bold text-arx-on-tile">Rx</span>
              </div>
            </div>
            <p className="text-sm mb-0.5 text-arx-slate">Order <span className="font-bold">#{secondShipment ? `${ORDER_NUMBER}-2` : ORDER_NUMBER}</span></p>
            <p className="text-sm mb-4 text-arx-slate">Placed on <span className="font-bold">{orderDate}</span></p>
            {bridge && workflowData.selectedPharmacy?.name && (
              <p className="text-sm mb-4 text-arx-slate">Shipping from <span className="font-bold">{workflowData.selectedPharmacy.name}</span></p>
            )}
            <p className="text-sm leading-relaxed text-arx-body-copy">
              Track each step below. We'll keep this tracker updated as your medication moves forward and notify you by text when it ships.
            </p>
          </div>

          <section>
            <div className="flex items-center gap-2 mb-3">
              <span className="w-2.5 h-2.5 rounded-full bg-arx-primary inline-block" />
              <h3 className="font-semibold text-sm text-arx-link">{PROGRAM.name} delivery status</h3>
            </div>
            <div className="space-y-2">
              {steps.map(step => (
                <StepRow
                  key={step.n}
                  step={step}
                  onClick={step.n === 5 && step.status === "done" ? () => navigate("/medication-delivered") : undefined}
                />
              ))}
            </div>
          </section>
        </div>
    </main>
  );
}
