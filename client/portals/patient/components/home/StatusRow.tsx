import { Check } from "lucide-react";
import type { TrackedStatus } from "@/workflows/standard/tracking";

/** One numbered step: done, current, or pending. The home tracker and the delivered screen's adherence rows share it. */
export function StatusIcon({ n, status }: { n: number; status: TrackedStatus }) {
  if (status === "done") {
    return (
      <div className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 bg-arx-step-done">
        <Check className="w-4 h-4 text-arx-white" strokeWidth={3} aria-hidden="true" />
      </div>
    );
  }
  if (status === "current") {
    return (
      <div className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 bg-arx-marker">
        <span className="text-arx-on-marker font-bold text-sm">{n}</span>
      </div>
    );
  }
  return (
    <div className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 font-semibold text-sm border-2 border-arx-borders text-arx-inactive bg-arx-white">
      {n}
    </div>
  );
}

export default function StatusRow({
  n,
  label,
  sub,
  status,
  icon,
  onClick,
}: {
  n: number;
  label: string;
  sub: string | null;
  status: TrackedStatus;
  /** An icon on the right and a tap target. Omit for a read-only row. */
  icon?: React.ReactNode;
  onClick?: () => void;
}) {
  const active = status === "current";
  const tone = active ? "bg-arx-step-row" : onClick ? "bg-arx-white border border-arx-borders hover:bg-arx-background" : "bg-arx-white border border-arx-borders";
  const body = (
    <>
      <StatusIcon n={n} status={status} />
      <div className="flex-1 min-w-0 text-left">
        <p className={`font-semibold text-sm ${active ? "text-arx-on-step-row" : "text-arx-slate"}`}>{label}</p>
        {sub && <p className={`text-xs mt-0.5 ${active ? "text-arx-on-step-row/75" : "text-arx-body-copy"}`}>{sub}</p>}
      </div>
      {icon && <div className={active ? "text-arx-on-step-row/70" : "text-arx-primary"}>{icon}</div>}
    </>
  );
  const cls = `w-full flex items-center gap-4 px-4 py-3.5 rounded-2xl transition-colors ${tone}`;
  return onClick ? (
    <button type="button" onClick={onClick} className={cls}>{body}</button>
  ) : (
    <div className={cls}>{body}</div>
  );
}
