import type { CSSProperties } from "react";
import { ChevronRight } from "lucide-react";
import type { NextStep } from "./guidedNav";
import type { TriggerRow } from "@/engine/workflow/triggers";

/**
 * The rail's forward button. It reads "Next" and sends the step that moves the case on. When the next thing is the patient's own
 * tap it reads "Skip" and sends what the patient would have sent (`NextStep.skip`). Same place and size either way. A Skip with
 * nothing safe to send is off, and the rail says why.
 */
export default function StepButton({
  next,
  fire,
  skip,
  className,
  style,
}: {
  next: NextStep;
  fire: (row: TriggerRow) => void;
  skip: (plan: Extract<NextStep, { kind: "patient" }>["skip"]) => void;
  className: string;
  style?: CSSProperties;
}) {
  const isSkip = next.kind === "patient";
  const off = next.kind === "patient" ? next.skip.events.length === 0 : next.kind !== "fire";
  return (
    <button
      onClick={() => (next.kind === "fire" ? fire(next.row) : next.kind === "patient" && skip(next.skip))}
      disabled={off}
      title={next.kind === "patient" && next.skip.blocked ? next.skip.blocked : undefined}
      className={className}
      style={style}
    >
      {isSkip ? "Skip" : "Next"}
      <ChevronRight size={13} aria-hidden="true" />
    </button>
  );
}
