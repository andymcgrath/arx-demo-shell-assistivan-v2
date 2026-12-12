import type { WorkflowData } from "@/engine/types";

/**
 * What the Standard patient's home and delivered screens track. The workflow owns the steps and when each one is done, so the
 * screens draw them and hold no copy of the logic (CLAUDE.md rule 13). Inline here until a second scenario needs them (rule 6).
 */
export interface TrackedStep {
  id: string;
  label: string;
  /** True once the step has happened. */
  done: (d: WorkflowData) => boolean;
  /** A short badge for the step, or null. */
  pill?: (d: WorkflowData) => { text: string; tone: "success" | "danger" } | null;
}

export type TrackedStatus = "done" | "current" | "pending";

/** Benefits investigation, as the patient sees it on Home while BI and the PA run. */
export const BI_TRACKER_STEPS: TrackedStep[] = [
  { id: "coverage", label: "Coverage determination", done: (d) => d.biStatus === "complete" },
  {
    id: "pa",
    label: "Prior authorization check",
    done: (d) => d.paStatus === "approved" || d.paStatus === "denied",
    pill: (d) => (d.paStatus === "approved" ? { text: "PA approved", tone: "success" } : d.paStatus === "denied" ? { text: "PA denied", tone: "danger" } : null),
  },
];

/** The patient's own steps after delivery. Each is a tap on a screen, so none has an agent or a timer behind it. */
export const ADHERENCE_STEPS: TrackedStep[] = [
  { id: "first_dose", label: "First dose education", done: (d) => !!d.firstDoseEducationViewed },
  { id: "articles", label: "Ongoing support", done: (d) => !!d.articlesViewed },
  { id: "refill", label: "Refills and monitoring", done: (d) => !!d.refillRequested },
];

/** Each step's status for this data: done, then the first step not done is current, the rest pending. */
export function statuses(steps: TrackedStep[], d: WorkflowData): TrackedStatus[] {
  const firstOpen = steps.findIndex((s) => !s.done(d));
  return steps.map((s, i) => (s.done(d) ? "done" : i === firstOpen ? "current" : "pending"));
}

/** BI is the thing the Standard home shows: the case has started BI and the PA has not been approved. */
export const showsBiTracker = (d: WorkflowData): boolean => d.biStatus !== "none" && d.paStatus !== "approved";
