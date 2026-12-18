import { useState } from "react";
import { ChevronRight, Plus, X } from "lucide-react";
import { Button } from "@/ui/button";
import { Input } from "@/ui/input";

/** The kit's button and input carry generic colors. A patient screen reads the brand's, so each one overrides them with tokens. */
const ACTION = "bg-arx-action text-arx-on-action hover:bg-arx-action-hover";
const DISABLED = "bg-arx-borders text-arx-inactive hover:bg-arx-borders disabled:opacity-100";

/**
 * Shared body for the Triage intake's "Additional medications" and "Allergies" screens: add free-text entries as chips,
 * then continue. Continuing with an empty list is allowed and means "none". The screen exists to make sure the patient was
 * asked, not to force an entry.
 */
export default function ListEntryScreen({
  icon,
  title,
  subtitle,
  inputLabel,
  addLabel,
  suggestions,
  emptyContinueLabel,
  onSubmit,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  inputLabel: string;
  addLabel: string;
  suggestions: string[];
  emptyContinueLabel: string;
  onSubmit: (items: string[]) => void;
}) {
  const [items, setItems] = useState<string[]>([]);
  const [draft, setDraft] = useState("");

  const add = (value: string) => {
    const v = value.trim();
    if (!v || items.some((i) => i.toLowerCase() === v.toLowerCase())) return;
    setItems((prev) => [...prev, v]);
    setDraft("");
  };

  return (
    <main className="flex-grow bg-arx-white min-h-full">
      <div className="max-w-lg mx-auto px-5 py-6">
        <div className="w-12 h-12 rounded-xl bg-arx-sky flex items-center justify-center text-arx-primary mb-4">{icon}</div>
        <h1 className="text-2xl font-bold text-arx-slate mb-1 leading-snug">{title}</h1>
        <p className="text-sm text-arx-body-copy mb-5">{subtitle}</p>

        <div className="flex gap-2 mb-3">
          <Input
            type="text"
            value={draft}
            placeholder={inputLabel}
            aria-label={inputLabel}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && add(draft)}
            className="flex-1 min-w-0 h-auto px-4 py-3 rounded-xl text-sm text-arx-slate bg-arx-white border-arx-borders placeholder:text-arx-body-copy focus-visible:ring-0 focus-visible:ring-offset-0 focus-visible:border-arx-primary"
          />
          <Button
            type="button"
            onClick={() => add(draft)}
            disabled={!draft.trim()}
            aria-label={addLabel}
            className={`h-auto px-4 rounded-xl font-semibold ${draft.trim() ? ACTION : DISABLED}`}
          >
            <Plus className="w-4 h-4" /> Add
          </Button>
        </div>

        <div className="flex flex-wrap gap-2 mb-5">
          {suggestions
            .filter((s) => !items.includes(s))
            .map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => add(s)}
                className="text-xs px-3 py-1.5 rounded-full border border-arx-borders text-arx-body-copy hover:border-arx-primary hover:text-arx-primary transition-colors"
              >
                + {s}
              </button>
            ))}
        </div>

        {items.length > 0 && (
          <ul className="space-y-2 mb-5">
            {items.map((item) => (
              <li key={item} className="flex items-center justify-between bg-arx-sky/30 rounded-xl px-4 py-3">
                <span className="text-sm font-medium text-arx-slate">{item}</span>
                <button
                  type="button"
                  onClick={() => setItems((prev) => prev.filter((i) => i !== item))}
                  aria-label={`Remove ${item}`}
                  className="text-arx-body-copy hover:text-arx-primary"
                >
                  <X className="w-4 h-4" />
                </button>
              </li>
            ))}
          </ul>
        )}

        <Button type="button" onClick={() => onSubmit(items)} className={`w-full h-auto font-semibold py-3.5 rounded-lg ${ACTION}`}>
          <span>{items.length > 0 ? "Continue" : emptyContinueLabel}</span>
          <ChevronRight className="w-5 h-5" />
        </Button>
      </div>
    </main>
  );
}
