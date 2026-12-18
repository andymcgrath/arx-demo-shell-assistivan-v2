import { ArrowLeft, ShieldCheck } from "lucide-react";
import { useNavigate } from "@/lib/portalRouter";
import { useWorkflowDispatch } from "@/engine/WorkflowProvider";

/**
 * PLACEHOLDER. Real re-verification is not designed yet. This screen stands in for the program's periodic check that the
 * patient's insurance and PA are still active, so the journey has something to show here. It adds no behavior: opening it
 * and tapping "Got it" only sends ACKNOWLEDGE_REVERIFICATION. It is framed as an insurance re-check (Standard is a
 * commercial-insurance PA scenario). A free-drug program's eligibility re-check is a different step (`incomeStatus`).
 * Keep the "Placeholder" label until the step is designed.
 */
export default function ReVerification() {
  const navigate = useNavigate();
  const dispatch = useWorkflowDispatch();

  const handleAcknowledge = () => {
    dispatch("ACKNOWLEDGE_REVERIFICATION", { portal: "patient" });
    navigate("/medication-delivered");
  };

  return (
    <main className="flex-grow bg-arx-white min-h-full">
      <div className="max-w-lg mx-auto px-5 py-3">
        <button
          onClick={() => navigate("/medication-delivered")}
          className="w-9 h-9 rounded-full bg-arx-sky/40 flex items-center justify-center hover:bg-arx-primary hover:text-arx-on-primary transition-colors text-arx-primary mb-3"
          aria-label="Go back"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>

        <div className="w-11 h-11 rounded-full bg-arx-primary flex items-center justify-center text-arx-on-primary mb-4">
          <ShieldCheck className="w-5 h-5" aria-hidden="true" />
        </div>
        <h1 className="text-2xl font-bold text-arx-slate mb-2 leading-snug">Staying enrolled</h1>
        <p className="text-sm leading-relaxed text-arx-body-copy mb-6">
          Every so often, your care team checks with your insurance to confirm your plan and prior authorization are still
          active. If anything changes, they reach out before it affects your next delivery. There's nothing you need to do right now.
        </p>

        <div className="bg-arx-background rounded-2xl border border-arx-borders p-5 mb-6">
          <p className="text-xs font-semibold text-arx-primary mb-1">Placeholder</p>
          <p className="text-sm text-arx-body-copy leading-relaxed">
            This screen stands in for a step that hasn't been designed yet. For now it's just a placeholder so the journey has
            something to show here.
          </p>
        </div>

        <button
          onClick={handleAcknowledge}
          className="w-full bg-arx-action text-arx-on-action font-semibold py-3.5 rounded-lg hover:bg-arx-action-hover transition-colors"
        >
          Got it
        </button>
      </div>
    </main>
  );
}
