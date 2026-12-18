import { cn } from "@/lib/utils";
import type { ViewId } from "@/brand/schema";
import type { ToggleOption } from "./view";

/**
 * The Patient view switch in the shell header. Off is the full view, on is the patient's phone alone. It shows when a brand
 * lists both views (`toggleOptions` returns null otherwise).
 */
export default function ViewToggle({ options, onChange }: { options: ToggleOption[]; onChange: (view: ViewId) => void }) {
  const on = !!options.find((o) => o.id === "patient")?.active;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label="Patient view"
      onClick={() => onChange(on ? "full" : "patient")}
      className="flex items-center gap-2 h-7 px-1 text-[11px] font-medium text-white/70 hover:text-white transition-colors"
    >
      <span className={cn("relative inline-block h-4 w-7 rounded-full transition-colors", on ? "bg-indigo-500" : "bg-white/25")} aria-hidden="true">
        <span className={cn("absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all", on ? "left-3.5" : "left-0.5")} />
      </span>
      Patient view
    </button>
  );
}
