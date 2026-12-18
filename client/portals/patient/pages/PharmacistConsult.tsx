import { useState } from "react";
import { Check, ChevronRight, Phone, Stethoscope } from "lucide-react";
import { useNavigate } from "@/lib/portalRouter";
import { usePersonaState, useWorkflowDispatch } from "@/engine/WorkflowProvider";
import { screenMapFor } from "@/workflows/screenMaps";
import { nextPath } from "@/engine/workflow/screens";
import { PROGRAM } from "@/portals/patient/config/branding";
import { Button } from "@/ui/button";

const OPTIONS = [
  { value: true, title: "Yes, I'd like to talk to a pharmacist", body: "A pharmacist will call you before your delivery to answer questions." },
  { value: false, title: "No thanks, I'm all set", body: "You can still call the pharmacy any time." },
];

/** Triage intake, question 3 of 3 (Standard). The patient says whether they want a pharmacist to call. */
export default function PharmacistConsult() {
  const navigate = useNavigate();
  const dispatch = useWorkflowDispatch();
  const { workflowData } = usePersonaState("patient");
  const [choice, setChoice] = useState<boolean | null>(null);

  const submit = () => {
    if (choice === null) return;
    dispatch("ANSWER_PHARMACIST_CONSULT", { portal: "patient", requested: choice });
    const map = screenMapFor(workflowData.flowType);
    const next = map && nextPath(map, workflowData.flowType, "/pharmacist-consult");
    if (next) navigate(next);
  };

  return (
    <main className="flex-grow bg-arx-white min-h-full">
      <div className="max-w-lg mx-auto px-5 py-6">
        <div className="w-12 h-12 rounded-xl bg-arx-sky flex items-center justify-center text-arx-primary mb-4">
          <Stethoscope className="w-6 h-6" />
        </div>
        <h1 className="text-2xl font-bold text-arx-slate mb-1 leading-snug">Would you like to speak with a pharmacist?</h1>
        <p className="text-sm text-arx-body-copy mb-5">
          A pharmacist can walk you through how to take {PROGRAM.drugDisplayName}, what to expect, and answer any questions before it ships.
        </p>

        <div className="space-y-3 mb-6" role="radiogroup" aria-label="Pharmacist consultation">
          {OPTIONS.map((o) => {
            const selected = choice === o.value;
            return (
              <button
                key={String(o.value)}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => setChoice(o.value)}
                className={`w-full text-left rounded-2xl border p-4 flex items-start gap-3 transition-colors ${selected ? "border-arx-primary bg-arx-sky/25" : "border-arx-borders bg-arx-white hover:border-arx-primary"}`}
              >
                <div className={`w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5 border ${selected ? "bg-arx-primary border-arx-primary text-arx-on-primary" : "border-arx-borders text-transparent"}`}>
                  <Check className="w-4 h-4" strokeWidth={3} />
                </div>
                <div>
                  <p className="text-sm font-bold text-arx-slate flex items-center gap-2">
                    {o.value && <Phone className="w-4 h-4 text-arx-primary" />}
                    {o.title}
                  </p>
                  <p className="text-xs text-arx-body-copy mt-0.5">{o.body}</p>
                </div>
              </button>
            );
          })}
        </div>

        <Button
          type="button"
          onClick={submit}
          disabled={choice === null}
          className={`w-full h-auto font-semibold py-3.5 rounded-lg ${choice !== null ? "bg-arx-action text-arx-on-action hover:bg-arx-action-hover" : "bg-arx-borders text-arx-inactive hover:bg-arx-borders disabled:opacity-100"}`}
        >
          <span>Continue</span>
          <ChevronRight className="w-5 h-5" />
        </Button>
      </div>
    </main>
  );
}
