/**
 * demoStore — shell infrastructure only
 *
 * The XState actor (actorSingleton.ts / workflowMachine.ts) is the single
 * source of truth for all workflow state: enrollment, consent, PA, pharmacy,
 * events log, undo snapshots. Components read workflow state via
 * usePersonaState() or useSelector(actor, ...).
 *
 * This store holds only five things:
 *   view      — how the demo is presented, "full" or "patient" (shell state, never in the machine, so switching
 *     view keeps progress and a reset keeps the current view; see shell/view.ts)
 *   flowType  — which workflow is active (drives which XState machine to use)
 *   demoId    — which brand demo is selected in the dropdown (a flow plus its fork choices)
 *   enrollmentFormTabOpen — CRM UI tab state
 *   resetNonce — bumped on every resetDemo() call. Portals with their own
 *     internal navigation guards (e.g. the patient portal's StateDrivenNav)
 *     watch this to force-navigate back to the correct screen on reset, even
 *     when the guard would otherwise ignore a state-driven navigation.
 *
 * Persisted to sessionStorage so a page refresh restores the active flow.
 * On restore, DemoShell's mount effect calls switchWorkflow() to match the
 * actor to the persisted flowType.
 */
import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { resetCurrentWorkflowActor } from "../engine/actorSingleton";
import { BRAND, DEFAULT_DEMO, DEFAULT_FLOW, findDemo, isFlowEnabled } from "@/brand";
import type { BrandDemo, ViewId } from "@/brand/schema";
import { resolveView, viewFromSearch } from "@/shell/view";

// ── Re-exports so existing portal imports keep working ────────────────────────

export type { DemoEvent } from '../engine/types';
export type { FlowType } from '../engine/types';

// ── Constants (used by Field portal) ─────────────────────────────────────────
//
// FIELD_TASKS, FIELD_CASES, and FIELD_HCPS used to live here, but they were
// disconnected from the Field Portal dashboard's own ad hoc data and from
// each other. They've been replaced by the unified, persisted dataset in
// client/store/fieldStore.ts. FIELD_PATIENTS stays here for now — the "My
// Patients" tab isn't part of that unification.

export interface FieldPatient {
  id: string;
  patient: string;
  arbId: string;
  dob: string;
  primaryPrescriber: string;
  primarySOC: string;
  territory: string;
  region: string;
  consentExpi: string;
  enrollmentDate: string;
}

export const FIELD_PATIENTS: FieldPatient[] = [
  {
    id: "AF-856097",
    patient: "EMILIONO BR...",
    arbId: "AF-856097",
    dob: "Sep 3, 1980",
    primaryPrescriber: "---",
    primarySOC: "---",
    territory: "---",
    region: "---",
    consentExpi: "09/05/24, 03:...",
    enrollmentDate: "09/05/24",
  },
  {
    id: "AF-165218",
    patient: "●●●●●●●●●●",
    arbId: "AF-165218",
    dob: "Sep 1, 1990",
    primaryPrescriber: "DR SMITH",
    primarySOC: "NYC SOC",
    territory: "NY METRO",
    region: "Northeast",
    consentExpi: "09/13/24, 12:...",
    enrollmentDate: "09/13/24",
  },
  {
    id: "AF-126641",
    patient: "●●●●●●●●●●",
    arbId: "AF-126641",
    dob: "Sep 2, 1990",
    primaryPrescriber: "DR THOMPSON",
    primarySOC: "Boston SOC",
    territory: "MA AREA",
    region: "Northeast",
    consentExpi: "---",
    enrollmentDate: "08/15/24",
  },
  {
    id: "AF-138020",
    patient: "●●●●●●●●●●",
    arbId: "AF-138020",
    dob: "Jun 15, 1975",
    primaryPrescriber: "JOHN MAJKUS",
    primarySOC: "NJ SOC",
    territory: "NJ AREA",
    region: "Mid-Atlantic",
    consentExpi: "10/20/24, 14:...",
    enrollmentDate: "10/20/24",
  },
  {
    id: "AF-145321",
    patient: "●●●●●●●●●●",
    arbId: "AF-145321",
    dob: "Mar 22, 1985",
    primaryPrescriber: "DR WILLIAMS",
    primarySOC: "Philadelphia SOC",
    territory: "PA METRO",
    region: "Mid-Atlantic",
    consentExpi: "11/05/24, 09:...",
    enrollmentDate: "11/05/24",
  },
  {
    id: "AF-152789",
    patient: "●●●●●●●●●●",
    arbId: "AF-152789",
    dob: "Dec 8, 1992",
    primaryPrescriber: "DR JOHNSON",
    primarySOC: "Hartford SOC",
    territory: "CT AREA",
    region: "Northeast",
    consentExpi: "12/18/24, 11:...",
    enrollmentDate: "12/18/24",
  },
];

// ── Types ─────────────────────────────────────────────────────────────────────

export type Portal = "HUB" | "Patient" | "Provider" | "Field" | "Analytics" | "iAssist";

export interface Pharmacy {
  name: string;
  address: string;
  phone: string;
  city: string;
  state: string;
  zip: string;
}

import type { FlowType } from '../engine/types';

export interface DemoState {
  /** How the demo is presented. Always one the brand enables. */
  view: ViewId;
  flowType: FlowType;
  /** The brand demo selected in the dropdown (`BrandDemo.id`). Its `flow` equals `flowType`. */
  demoId: string;
  enrollmentFormTabOpen: boolean;
  /** Bumped on every resetDemo() call — see file header comment. */
  resetNonce: number;
  /** Bumped when the presenter undoes a step. The patient portal re-syncs its screen to the machine. */
  undoNonce: number;
  /**
   * Bumped when the shell fires a step from outside the phone (the Trigger panel, the phase rail's Next). The patient portal
   * moves the phone to the screen for the new state, even off a screen it keeps the patient on, because the patient did not
   * cause this change. A step the patient's own phone sends does not bump it.
   */
  forceNavNonce: number;
}

export interface DemoActions {
  setView: (view: ViewId) => void;
  /** Signals that the machine just stepped back. Does not touch the machine. */
  markUndo: () => void;
  /** Signals that the shell just fired a step from outside the phone. Does not touch the machine. */
  forceNav: () => void;
  changeFlow: (flow: FlowType) => void;
  switchFlow: (newFlow: FlowType) => void;
  /** Remembers the selected demo and its flow. Does not touch the machine (see shell/demos.ts). */
  selectDemo: (demo: BrandDemo) => void;
  resetDemo: (flow?: FlowType) => void;
  closeEnrollmentFormTab: () => void;
  openEnrollmentFormTab: () => void;
}

export type DemoStore = DemoState & DemoActions;

/** `?view=` from the URL, when there is one. */
const viewFromUrl = (): ViewId | undefined => (typeof window === "undefined" ? undefined : viewFromSearch(window.location.search));

export const SEED: DemoState = {
  view: resolveView({ enabledViews: BRAND.enabledViews, param: viewFromUrl(), pinned: DEFAULT_DEMO.view }),
  flowType: DEFAULT_FLOW,
  demoId: DEFAULT_DEMO.id,
  enrollmentFormTabOpen: false,
  resetNonce: 0,
  undoNonce: 0,
  forceNavNonce: 0,
};

// ── Store ─────────────────────────────────────────────────────────────────────

export const useDemoStore = create<DemoStore>()(
  persist(
    (set, get) => ({
      ...SEED,

      setView(view): void {
        // The toggle only offers enabled views. Ignore anything else.
        if (resolveView({ enabledViews: BRAND.enabledViews, param: view }) === view) set({ view });
      },

      markUndo(): void {
        set({ undoNonce: get().undoNonce + 1 });
      },

      forceNav(): void {
        set({ forceNavNonce: get().forceNavNonce + 1 });
      },

      closeEnrollmentFormTab(): void {
        set({ enrollmentFormTabOpen: false });
      },

      openEnrollmentFormTab(): void {
        set({ enrollmentFormTabOpen: true });
      },

      changeFlow(flow): void {
        set({ flowType: flow });
      },

      switchFlow(newFlow): void {
        // Actor snapshot save/restore is handled by actorSingleton.switchWorkflow —
        // we only need to track the active flow name here for bootstrapping.
        // The first demo on that flow becomes the selected one, so the dropdown stays in step.
        const demo = BRAND.demos.find((d) => d.flow === newFlow);
        set({ flowType: newFlow, ...(demo ? { demoId: demo.id } : {}) });
      },

      selectDemo(demo): void {
        // A demo that pins a view opens in it. Otherwise the current view stays.
        set({ flowType: demo.flow, demoId: demo.id, view: demo.view ?? get().view });
      },

      resetDemo(flow): void {
        const targetFlow = flow ?? get().flowType;
        // A reset restarts the selected demo, so it keeps `demoId` and the current view.
        set({ ...SEED, flowType: targetFlow, demoId: get().demoId, view: get().view, resetNonce: get().resetNonce + 1 });
        resetCurrentWorkflowActor();
      },
    }),
    {
      name: "arx-demo-shell",
      storage: createJSONStorage(() => sessionStorage),
      // A stored flow this brand does not enable (an old session) falls back to the start flow.
      merge: (persisted, current) => {
        const merged = { ...current, ...(persisted as Partial<DemoStore>) };
        if (!isFlowEnabled(merged.flowType)) merged.flowType = DEFAULT_FLOW;
        // The stored demo must exist and run on the stored flow. Otherwise take the first demo on that flow.
        const demo = findDemo(merged.demoId);
        if (!demo || demo.flow !== merged.flowType) {
          merged.demoId = (BRAND.demos.find((d) => d.flow === merged.flowType) ?? DEFAULT_DEMO).id;
        }
        // A saved view this brand does not enable falls back. `?view=` beats the saved one. A session saved before
        // views existed has none and takes the demo's pin or the brand's first view.
        merged.view = resolveView({
          enabledViews: BRAND.enabledViews,
          param: viewFromUrl(),
          stored: (persisted as Partial<DemoStore> | undefined)?.view,
          pinned: findDemo(merged.demoId)?.view,
        });
        return merged;
      },
    }
  )
);
