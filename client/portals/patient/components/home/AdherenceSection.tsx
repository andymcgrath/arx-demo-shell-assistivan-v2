import { BookOpen, ChevronRight, Play, RefreshCw } from "lucide-react";
import { useNavigate } from "@/lib/portalRouter";
import { usePersonaState } from "@/engine/WorkflowProvider";
import { ADHERENCE_STEPS, statuses } from "@/workflows/standard/tracking";
import StatusRow from "./StatusRow";

const ROWS = [
  { sub: "Watch a short video on your first dose", icon: <Play className="w-5 h-5" /> },
  { sub: "Tips on side effects and staying on therapy", icon: <BookOpen className="w-5 h-5" /> },
  { sub: "Request your next fill", icon: <RefreshCw className="w-5 h-5" /> },
];
const GO = [null, "/articles", "/request-refill"] as const;

/**
 * "Staying on track" and "Staying enrolled" on the Standard delivered screen. Each adherence row is its own action, since
 * these steps are how the patient completes the journey: the first opens the first-dose guide (the caller owns that), the
 * others open their screens. The re-verification entry is a placeholder (see pages/ReVerification.tsx).
 */
export default function AdherenceSection({ onFirstDose }: { onFirstDose: () => void }) {
  const navigate = useNavigate();
  const { workflowData } = usePersonaState("patient");
  const status = statuses(ADHERENCE_STEPS, workflowData);

  return (
    <>
      <section>
        <div className="flex items-center gap-2 mb-3">
          <span className="w-2 h-2 rounded-full bg-arx-primary inline-block" />
          <h3 className="font-semibold text-sm text-arx-link">Staying on track</h3>
        </div>
        <div className="space-y-2.5">
          {ADHERENCE_STEPS.map((step, i) => (
            <StatusRow
              key={step.id}
              n={i + 1}
              label={step.label}
              sub={ROWS[i].sub}
              status={status[i]}
              icon={ROWS[i].icon}
              onClick={GO[i] ? () => navigate(GO[i]!) : onFirstDose}
            />
          ))}
        </div>
      </section>

      <section>
        <div className="flex items-center gap-2 mb-3">
          <span className="w-2 h-2 rounded-full bg-arx-primary inline-block" />
          <h3 className="font-semibold text-sm text-arx-link">Staying enrolled</h3>
        </div>
        <button
          onClick={() => navigate("/reverification")}
          className="w-full text-left bg-arx-white rounded-2xl border border-arx-borders p-5 hover:border-arx-primary transition-colors flex items-center justify-between gap-3"
        >
          <div>
            <p className="font-bold text-arx-slate text-sm mb-1">Insurance check-ins</p>
            <p className="text-xs text-arx-body-copy">How we keep your coverage and PA active</p>
          </div>
          <ChevronRight className="w-5 h-5 text-arx-primary flex-shrink-0" />
        </button>
      </section>
    </>
  );
}
