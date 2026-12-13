import { Check } from "lucide-react";
import { usePersonaState } from "@/engine/WorkflowProvider";
import { journeyAt } from "@/engine/workflow/journey";
import { phaseStyle } from "./phaseStyle";
import { definitionFor } from "@/workflows/definitions";

/**
 * "Behind the scenes", the panel beside the phone in the patient view. The phone shows almost none of the work (the payer, the
 * CRM, the provider), so this says in a sentence per step who is doing it. It lists the phase the case is in, with the current
 * step marked. The steps and their words come from the workflow's journey (workflows/standard/journey.ts), judged on the case's
 * data, so it can never disagree with the phone or the phase rail. A workflow with no journey draws nothing.
 *
 * It is shell chrome, like the rail, so it sits on the shell's own light card and not on brand tokens. The brand's colors
 * stay inside the phone.
 */
export default function StepExplainer() {
  const { workflowData } = usePersonaState("patient");
  const journey = definitionFor(workflowData.flowType)?.journey;
  if (!journey?.length) return null;
  const { phases, phaseIndex } = journeyAt(journey, workflowData);
  const phase = phases[phaseIndex];
  const { accent } = phaseStyle(phaseIndex);

  return (
    <aside aria-label="Behind the scenes" className="flex-1 min-w-[320px] overflow-y-auto px-8 py-8">
      <div className="max-w-md bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
        <p className="text-[11px] font-semibold uppercase tracking-wide mb-1" style={{ color: accent }}>Behind the scenes</p>
        <h2 className="text-xl font-bold text-slate-800 mb-4">{phase.name}</h2>

        <ol className="space-y-2.5">
          {phase.steps.map((step) => {
            const current = step.status === "current";
            return (
              <li
                key={step.id}
                aria-current={current ? "step" : undefined}
                className="rounded-xl px-4 py-3 border-[1.5px]"
                style={{ background: current ? `${accent}1F` : "transparent", borderColor: current ? accent : "transparent" }}
              >
                <p className={`flex items-center gap-1.5 text-[13px] font-semibold mb-1 ${current ? "text-slate-800" : "text-slate-600"}`}>
                  {step.status === "done" && <Check className="w-3.5 h-3.5" style={{ color: accent }} strokeWidth={3} aria-label="Done" />}
                  {step.label}
                </p>
                <p className="text-[12.5px] leading-relaxed text-slate-600">{step.explainer}</p>
              </li>
            );
          })}
        </ol>
      </div>
    </aside>
  );
}
