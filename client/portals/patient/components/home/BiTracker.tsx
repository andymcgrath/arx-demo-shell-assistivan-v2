import { ShieldCheck } from "lucide-react";
import { usePersonaState } from "@/engine/WorkflowProvider";
import { BI_TRACKER_STEPS, showsBiTracker, statuses } from "@/workflows/standard/tracking";
import StatusRow from "./StatusRow";

/**
 * Benefits-investigation tracker on the Standard home screen. While BI and the PA run, the patient sees what is being checked
 * and where each check stands, in place of a static "processing" card. The steps and when each is done come from the workflow
 * (workflows/standard/tracking.ts). The card draws nothing once the PA is approved: the patient has moved on.
 */
export default function BiTracker() {
  const { workflowData } = usePersonaState("patient");
  if (!showsBiTracker(workflowData)) return null;
  const status = statuses(BI_TRACKER_STEPS, workflowData);

  return (
    <div className="space-y-5">
      <div className="bg-arx-white rounded-2xl shadow-sm p-5 border border-arx-borders">
        <div className="flex items-start justify-between gap-3 mb-3">
          <h2 className="text-xl font-bold leading-snug text-arx-slate">We're reviewing your benefits and coverage</h2>
          <div className="flex-shrink-0 w-12 h-12 rounded-xl flex items-center justify-center bg-arx-sky">
            <ShieldCheck className="w-6 h-6 text-arx-primary" aria-hidden="true" />
          </div>
        </div>
        <p className="text-sm mb-3 text-arx-slate">
          Typically resolves <span className="font-bold">within 48 hours</span>
        </p>
        <p className="text-sm leading-relaxed text-arx-body-copy">
          There's nothing you need to do right now. We're verifying your coverage and checking whether prior authorization is
          required. We'll text you the moment there's an update.
        </p>
      </div>

      <section>
        <div className="flex items-center gap-2 mb-3">
          <span className="w-2.5 h-2.5 rounded-full bg-arx-primary inline-block" />
          <h3 className="font-semibold text-sm text-arx-link">Benefits investigation status</h3>
        </div>
        <div className="space-y-2">
          {BI_TRACKER_STEPS.map((step, i) => (
            <StatusRow key={step.id} n={i + 1} label={step.label} sub={step.pill?.(workflowData)?.text ?? null} status={status[i]} />
          ))}
        </div>
      </section>
    </div>
  );
}
