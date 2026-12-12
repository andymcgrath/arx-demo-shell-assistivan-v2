import { useState } from "react";
import { ArrowLeft, Check, Truck } from "lucide-react";
import { useNavigate } from "@/lib/portalRouter";
import { usePersonaState, useWorkflowDispatch } from "@/engine/WorkflowProvider";
import { PROGRAM } from "@/portals/patient/config/branding";

const BACK = "w-9 h-9 rounded-full bg-arx-sky/40 flex items-center justify-center hover:bg-arx-primary hover:text-arx-on-primary transition-colors text-arx-primary mb-3";

/** "Refills and monitoring" (Standard, after delivery). Submitting sends REQUEST_REFILL. The pharmacy is the one the case was filled by. */
export default function RequestRefill() {
  const navigate = useNavigate();
  const dispatch = useWorkflowDispatch();
  const { workflowData } = usePersonaState("patient");
  const [submitted, setSubmitted] = useState(false);
  const pharmacy = workflowData.selectedPharmacy?.name ?? "Your pharmacy";

  const handleSubmit = () => {
    setSubmitted(true);
    dispatch("REQUEST_REFILL", { portal: "patient" });
  };

  if (submitted) {
    return (
      <main className="flex-grow flex items-center justify-center px-6 py-12 bg-arx-primary min-h-full">
        <div className="text-center max-w-sm mx-auto">
          <div className="w-20 h-20 rounded-full border-4 border-arx-on-primary/30 flex items-center justify-center mx-auto mb-8">
            <Check className="w-10 h-10 text-arx-on-primary" strokeWidth={3} />
          </div>
          <h1 className="text-2xl font-bold text-arx-on-primary mb-4 leading-snug">Refill requested</h1>
          <p className="text-arx-on-primary/90 text-sm leading-relaxed mb-10">
            {pharmacy} has your request. You'll get a text once it ships, same as last time.
          </p>
          <button
            onClick={() => navigate("/medication-delivered")}
            className="w-full border-2 border-arx-on-primary text-arx-on-primary font-semibold py-3.5 rounded-lg hover:bg-arx-on-primary/10 transition-colors"
          >
            Done
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="flex-grow bg-arx-white min-h-full">
      <div className="max-w-lg mx-auto px-5 py-3">
        <button onClick={() => navigate("/medication-delivered")} className={BACK} aria-label="Go back">
          <ArrowLeft className="w-4 h-4" />
        </button>
        <h1 className="text-2xl font-bold text-arx-slate mb-1">Request a refill</h1>
        <p className="text-sm text-arx-body-copy mb-5">Confirm the details below and we'll route it to your pharmacy.</p>

        <div className="bg-arx-white rounded-2xl border border-arx-borders p-5 mb-5">
          <div className="flex items-center gap-3 mb-4 pb-4 border-b border-arx-borders">
            <div className="w-11 h-11 rounded-xl flex items-center justify-center bg-arx-sky flex-shrink-0">
              <span className="text-lg">💊</span>
            </div>
            <div>
              <p className="font-bold text-arx-slate text-sm">{PROGRAM.drugDisplayName || PROGRAM.name}</p>
              <p className="text-xs text-arx-body-copy">{PROGRAM.description ?? "30-day supply"}</p>
            </div>
          </div>
          <div className="flex items-start gap-2">
            <Truck className="w-4 h-4 text-arx-primary flex-shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-arx-slate">Ships from {pharmacy}</p>
              <p className="text-xs text-arx-body-copy">Same pharmacy and address as your last delivery</p>
            </div>
          </div>
        </div>

        <button
          onClick={handleSubmit}
          className="w-full bg-arx-action text-arx-on-action font-semibold py-3.5 rounded-lg hover:bg-arx-action-hover transition-colors"
        >
          Request refill
        </button>
      </div>
    </main>
  );
}
