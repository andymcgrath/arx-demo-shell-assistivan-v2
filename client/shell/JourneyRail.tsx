import { Check, ChevronLeft, ChevronRight, ClipboardList, FileText, Heart, Repeat, ShieldCheck, Truck, type LucideIcon } from "lucide-react";
import { createInitialWorkflowData } from "@/engine/workflow/baseData";
import { journeyAt } from "@/engine/workflow/journey";
import type { JourneyPhase } from "@/engine/workflow/types";
import { doneCount, useJourneyReplay } from "./useJourneyReplay";
import { nextStep } from "./guidedNav";
import { useTriggerRows } from "./useTriggerRows";

/** One icon and one color per phase, by position. They are shell chrome, so they are not brand colors. */
const PHASE_STYLE: { icon: LucideIcon; color: string }[] = [
  { icon: FileText, color: "#AFA9EC" },
  { icon: ClipboardList, color: "rgba(255,255,255,.85)" },
  { icon: ShieldCheck, color: "#60A5FA" },
  { icon: Truck, color: "#FAC775" },
  { icon: Heart, color: "#97C459" },
  { icon: Repeat, color: "#F09595" },
];
const styleOf = (i: number) => PHASE_STYLE[i % PHASE_STYLE.length];

/**
 * The patient view's phase rail for a workflow that tells a journey (its `journey` metadata). An icon rail lists the phases.
 * Beside it, the current phase's steps run down a timeline with "you are here". Next sends the step that moves the case on,
 * or says which screen to use on the phone. Back and an icon jump by replaying the scenario's ladder
 * (shell/useJourneyReplay.ts). The phases, the steps, and where the case is all come from the workflow.
 */
export default function JourneyRail({ journey }: { journey: JourneyPhase[] }) {
  const { data, rows, fire } = useTriggerRows();
  const { toPhase, back } = useJourneyReplay(journey);
  const view = journeyAt(journey, data);
  const phase = view.phases[view.phaseIndex];
  const { color } = styleOf(view.phaseIndex);
  const next = nextStep(data.flowType, data, rows);
  const hint = next.kind === "done" ? "Journey complete" : next.kind === "fire" ? "" : next.hint;
  const canGoBack = doneCount(view) > doneCount(journeyAt(journey, createInitialWorkflowData(data.flowType)));

  return (
    <aside aria-label="Your journey" className="w-[380px] shrink-0 bg-[#0f172a] flex gap-5 px-5 py-6 overflow-y-auto">
      <div className="w-[52px] shrink-0 flex flex-col gap-4 items-center">
        {view.phases.map((ph, i) => {
          const active = i === view.phaseIndex;
          const done = ph.steps.every((s) => s.status === "done");
          const { icon: Icon, color: c } = styleOf(i);
          return (
            <button
              key={ph.name}
              onClick={() => !active && toPhase(i)}
              className="flex flex-col items-center gap-1 group bg-transparent border-none p-0 cursor-pointer"
              aria-label={active ? `${ph.name} (current phase)` : `Jump to ${ph.name}`}
              title={active ? undefined : `Jump to ${ph.name}`}
            >
              <div
                className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-transform group-hover:scale-110"
                style={active ? { background: c, color: "#0f172a" } : done ? { border: `1.5px solid ${c}`, color: c } : { border: "1.5px solid rgba(255,255,255,.2)", color: "rgba(255,255,255,.4)" }}
              >
                {done && !active ? <Check size={14} aria-hidden="true" /> : <Icon size={14} aria-hidden="true" />}
              </div>
              <span className="text-[9px] text-center leading-tight max-w-[60px]" style={{ color: active ? "#fff" : "rgba(255,255,255,.4)", fontWeight: active ? 500 : 400 }}>
                {ph.name.split(" ")[0]}
              </span>
            </button>
          );
        })}
      </div>

      <div className="flex-1 min-w-0">
        <div className="text-[13px] font-medium mb-1" style={{ color }}>
          phase {view.phaseIndex + 1} of {view.phases.length}
        </div>
        <div className="text-[22px] font-bold text-white mb-1">{phase.name}</div>
        <div className="text-[14px] mb-4 min-h-[1.25rem]" style={{ color: "rgba(255,255,255,.5)" }}>
          {phase.note}
        </div>

        <ol className="relative pl-6">
          <div className="absolute left-[7px] top-2 bottom-2 w-[1.5px]" style={{ background: "rgba(255,255,255,.2)" }} />
          {phase.steps.map((s) => {
            const cur = s.status === "current";
            const done = s.status === "done";
            return (
              <li key={s.id} aria-current={cur ? "step" : undefined} className="relative py-[11px]">
                <span
                  className="absolute rounded-full block"
                  style={{
                    left: -16.25,
                    top: 15,
                    transform: "translateX(-50%)",
                    width: cur ? 14 : 11,
                    height: cur ? 14 : 11,
                    background: cur || done ? color : "transparent",
                    border: `1.5px solid ${cur || done ? color : "rgba(255,255,255,.35)"}`,
                  }}
                />
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[15px]" style={{ color: cur ? "#fff" : "rgba(255,255,255,.55)", fontWeight: cur ? 700 : 400 }}>
                    {s.label}
                  </span>
                  {cur && (
                    <span className="text-[13px]" style={{ color }}>
                      · you are here
                    </span>
                  )}
                </div>
              </li>
            );
          })}
        </ol>

        <div className="flex items-center gap-2 mt-6">
          <button
            onClick={back}
            disabled={!canGoBack}
            className="flex items-center gap-1 text-[12px] font-medium rounded-md px-3 py-1.5 border transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
            style={{ borderColor: "rgba(255,255,255,.2)", color: "#fff", background: "rgba(255,255,255,.06)" }}
          >
            <ChevronLeft size={13} aria-hidden="true" />
            Back
          </button>
          <button
            onClick={() => next.kind === "fire" && fire(next.row)}
            disabled={next.kind !== "fire"}
            className="flex items-center gap-1 text-[12px] font-medium rounded-md px-3 py-1.5 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
            style={{ background: color, color: "#0f172a" }}
          >
            Next
            <ChevronRight size={13} aria-hidden="true" />
          </button>
        </div>
        {hint && (
          <p className="mt-3 text-[12px] leading-snug" style={{ color: "rgba(255,255,255,.6)" }} aria-live="polite">
            {hint}
          </p>
        )}
      </div>
    </aside>
  );
}
