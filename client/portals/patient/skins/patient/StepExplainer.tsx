import { Check } from "lucide-react";
import { usePersonaState } from "@/engine/WorkflowProvider";
import { journeyAt } from "@/engine/workflow/journey";
import { definitionFor } from "@/workflows/definitions";

/**
 * "Behind the scenes", the panel beside the phone in the patient view. The phone shows almost none of the work (the payer, the
 * CRM, the provider), so this says in a sentence per step who is doing it. It lists the phase the case is in, with the current
 * step marked. The steps and their words come from the workflow's journey (workflows/standard/journey.ts), judged on the case's
 * data, so it can never disagree with the phone or the phase rail. A workflow with no journey draws nothing.
 */
export default function StepExplainer() {
  const { workflowData } = usePersonaState("patient");
  const journey = definitionFor(workflowData.flowType)?.journey;
  if (!journey?.length) return null;
  const { phases, phaseIndex } = journeyAt(journey, workflowData);
  const phase = phases[phaseIndex];

  return (
    <aside aria-label="Behind the scenes" className="w-[340px] shrink-0 overflow-y-auto bg-arx-background border-l border-arx-borders px-5 py-6">
      <div className="bg-arx-white rounded-2xl shadow-sm border border-arx-borders p-5">
        <p className="text-[11px] font-semibold uppercase tracking-wide mb-1 text-arx-link">Behind the scenes</p>
        <h2 className="text-xl font-bold text-arx-slate mb-4">{phase.name}</h2>

        <ol className="space-y-2.5">
          {phase.steps.map((step) => {
            const current = step.status === "current";
            return (
              <li
                key={step.id}
                aria-current={current ? "step" : undefined}
                className={`rounded-xl px-4 py-3 border-2 ${current ? "border-arx-primary bg-arx-sky/30" : "border-transparent"}`}
              >
                <p className={`flex items-center gap-1.5 text-[13px] font-semibold mb-1 ${current ? "text-arx-slate" : "text-arx-body-copy"}`}>
                  {step.status === "done" && <Check className="w-3.5 h-3.5 text-arx-link" strokeWidth={3} aria-label="Done" />}
                  {step.label}
                </p>
                <p className="text-[12.5px] leading-relaxed text-arx-body-copy">{step.explainer}</p>
              </li>
            );
          })}
        </ol>
      </div>
    </aside>
  );
}
