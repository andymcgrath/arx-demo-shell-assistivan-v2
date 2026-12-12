/**
 * portals.ts: the shell's tabs. Which portals a flow offers, their URL slugs, and the tab a flow opens on. Pure data and
 * functions over the scenario's facts, so tests can read them without loading every portal's screens.
 */
import type { FlowType } from "@/store/demoStore";
import { BRAND } from "@/brand";
import { scenarioFacts } from "@/workflows/scenarioFacts";
import { scenarioFor } from "@/workflows/scenarios";
import { audienceOf } from "@/workflows/coassist/forks";
import { entryOf } from "@/workflows/standard/forks";

export type PortalId = "crm" | "client" | "patient" | "analytics" | "insights" | "field" | "provider" | "iassist" | "rules" | "web" | "gateway";

// NOTE: the iAssist portal tab's URL slug is "iassist-hub", NOT "iassist".
// "/iassist" is a separate, pre-existing top-level deep-link route (see
// IAssistRedirect in App.tsx) that selects the iAssist flow and redirects
// here. If this slug were "iassist" it would collide with that route — any
// navigate("/iassist") from the tab/dropdown/reset below would get
// intercepted by App.tsx's <Route path="/iassist"> before ever reaching
// DemoShell, permanently bouncing back through IAssistRedirect instead of
// rendering the portal (this is exactly what caused the iAssist tab to
// "reload to HUB" when clicked).
export const PORTAL_SLUG: Record<PortalId, string> = {
  crm: "hub",
  client: "client",
  patient: "patient",
  analytics: "analytics",
  insights: "insights",
  field: "field",
  provider: "provider",
  iassist: "iassist-hub",
  rules: "rules",
  web: "web",
  gateway: "gateway",
};

export const SLUG_TO_PORTAL: Record<string, PortalId> = {
  hub: "crm",
  client: "client",
  patient: "patient",
  analytics: "analytics",
  insights: "insights",
  field: "field",
  provider: "provider",
  "iassist-hub": "iassist",
  rules: "rules",
  web: "web",
  gateway: "gateway",
};

/**
 * Canonical opening screen per workflow — single source of truth.
 * Used both when switching to a flow (dropdown) and when resetting while on
 * that flow, so the two always agree. Previously this was two independent,
 * inconsistent one-offs: a CoA_DTP-only check in the flow dropdown's
 * onChange, and a hardcoded "/provider" redirect for iAssist in App.tsx's
 * IAssistRedirect (which only fired via the /iassist deep link, not the
 * dropdown). Update this map — not scattered `if (flowType === ...)`
 * checks — if a workflow's starting portal ever needs to change.
 */
export const FLOW_START_PORTAL: Record<FlowType, PortalId> = {
  Fax_QS_PA_Approved: "crm",
  Fax_PAP_Audit: "crm",
  CoA_DTP: "provider",
  // CoA_Copay (WF4) is currently a direct copy of CoA_DTP (WF3) — same
  // starting portal, see coaCopay.ts.
  CoA_Copay: "provider",
  // CoA_Web_Copay: a client-managed web page starts the case (source `web`). There is no provider or CRM.
  CoA_Web_Copay: "web",
  // CoA_HCP_Enroll: the client's HCP web page starts the case (source `web`). No CRM.
  CoA_HCP_Enroll: "web",
  // CoA_Web_PAP: the client's web page starts the case (source `web`). No CRM.
  CoA_Web_PAP: "web",
  // CoA_Web_HCP_Patient: the client's web page starts the case (source `web`), with the CRM.
  CoA_Web_HCP_Patient: "provider",
  // CoA_Coverage (medical-benefit coverage, no PA/pricing/fulfillment) — same starting
  // portal as CoA_DTP/CoA_Copay, see workflows/coassist/.
  CoA_Coverage: "provider",
  CoA_Medical_Transfer: "provider",
  CoA_PAP: "provider",
  CoA_APA_Specialty: "provider",
  CoA_APA_Assistance: "provider",
  // "provider" is hidden for iAssist flows (see getPortals below) — the
  // dedicated "iassist" tab is this flow's dashboard/home, so that's what
  // switching to this flow, resetting it, or deep-linking via /iassist
  // should land on.
  iAssist_PA_Approved: "iassist",
  // iAssist_PAP (WF5) is a structural clone of WF4 — same starting portal.
  iAssist_PAP: "iassist",
  iAssist_Medical_Transfer: "iassist",
  iAssist_Buy_And_Bill: "iassist",
  iAssist_Buy_And_Bill_PAP: "iassist",
  // WF6's shared patient/provider web experience starts on the provider
  // portal's own home screen (PesHome) — the provider is the one who starts
  // a referral, and the role-selection home screen routes from there.
  PrES_PAP: "provider",
};

/**
 * The tab a flow opens on. A fax case starts in the CRM, like the Standard flow, even when its scenario is an eRx one that
 * starts in the EHR: the demo's intake decides (see `DemoRecipe.intake`). Every other flow opens where FLOW_START_PORTAL says.
 */
export function startPortalFor(flowType: FlowType, choices?: Record<string, string>): PortalId {
  // PrES, an extra entry point on the Standard flow: the HCP enrolls on the engagement site, which is the Provider tab.
  if (scenarioFacts(flowType).hasEngagementEntry && entryOf({ choices: choices ?? {} }) === "pres") return "provider";
  if (scenarioFor(flowType)?.intake === "fax") return "crm";
  // The two-site scenario (PrES then PES): a patient-start demo opens on the PES site, which is the Patient tab.
  if (scenarioFacts(flowType).isPesSite && audienceOf({ choices: choices ?? {} }) === "patient") return "patient";
  return FLOW_START_PORTAL[flowType];
}

function getProviderPortalLabel(flowType: string): string {
  return "Provider";
}

// Nav tab order (and the per-panel portal-selector dropdown order, which
// reuses this same list via getPortals) — Workforce (analytics) intentionally
// sits after Field now, for every workflow, per request. "insights" (tab
// label "Analytics") is a newer, separate placeholder tab — sits directly to
// the left of Workforce, visible in every workflow.
const PORTALS_BASE: { id: PortalId; color: string }[] = [
  // Every tab has its own hue. No two tabs share a color, so the persona color tells panels apart.
  // The client's web page and the gateway view exist only in a web-source scenario (see getPortals).
  { id: "web",       color: "#e11d48" },
  { id: "crm",       color: "#0176d3" },
  // "Client" — a straight duplicate of the HUB/CRM tab (same portal
  // component, same shared workflow state), placed directly to its right.
  // Kept as its own PortalId/component (see client/portals/client/) rather
  // than reusing CrmPortal directly, so it can diverge later without
  // touching the original HUB/CRM tab.
  { id: "client",    color: "#0ea5e9" },
  { id: "patient",   color: "#16a34a" },
  { id: "gateway",   color: "#475569" },
  { id: "provider",  color: "#7c3aed" },
  { id: "iassist",   color: "#d97706" },
  { id: "field",     color: "#14b8a6" },
  // The "insights" tab (label "Analytics") is suppressed until it is implemented. Its portal
  // component and slug stay, so restoring it means adding the entry back here.
  { id: "analytics", color: "#65a30d" },
  // "Product Mgmt" / Action Factory demo. Visible in every workflow (no flowType-based filtering below).
  { id: "rules",     color: "#c026d3" },
];

export function getPortals(flowType: string, choices?: Record<string, string>) {
  // Covers both WF4 (iAssist_PA_Approved) and WF5 (iAssist_PAP) — the latter
  // is a structural clone of the former, same tab layout.
  const { isIassistSource: isIAssistFlow, isFaxPap: isPapFlow, isWebSource, isHcpEnrollment, hasWebCrm, isPesSite } = scenarioFacts(flowType);
  const hiddenTabs = scenarioFor(flowType)?.recipe?.hideTabs ?? [];
  // Deliberately scoped to WF2 only (not PrES_PAP/WF5) — WF5 has its own
  // provider-facing PrES intake placeholder (see provider/index.tsx's
  // PresPapProviderExperience) and needs the tab visible, unlike WF2 which
  // has no provider screen at all.

  return PORTALS_BASE.filter(p => {
    // A web-source scenario starts on the client's web page and calls AssistRx through the gateway. The client owns the
    // CRM, so the HUB/CRM, Client, Provider, and Rules tabs are hidden. Every other scenario hides the web and gateway tabs.
    // The gateway view shows ABV and APA calls. An HCP enrollment makes neither, so it has no gateway tab.
    if (p.id === "gateway") return isWebSource && !isHcpEnrollment && !hasWebCrm;
    if (hiddenTabs.includes(p.id)) return false;
    // The PES site scenario has two web sites, as the default PrES PAP does: the PrES site on the Provider tab and the PES site on
    // the Patient tab. It has no separate web tab.
    if (p.id === "web") return isWebSource && !isPesSite;
    if (isWebSource && !isPesSite && p.id === "provider") return false;
    // A patient-start demo has no HCP, so the PrES site (the Provider tab) has no part in it.
    if (isPesSite && p.id === "provider" && audienceOf({ choices: choices ?? {} }) === "patient") return false;
    if (isWebSource && !hasWebCrm && (p.id === "crm" || p.id === "client" || p.id === "rules")) return false;
    // Show provider for workflows 1, 3, and 5, hide for workflow 4 (iAssist —
    // it has its own dedicated "iAssist" tab instead) and workflow 2
    // (Fax_PAP_Audit never requires a traditional PA, so there's no
    // provider-facing screen for this flow at all — see isPapFlow's use
    // elsewhere in this file, e.g. the step-bar labels/reset ladder).
    if (p.id === "provider" && (isIAssistFlow || isPapFlow)) return false;
    // Show iAssist only for workflow 4
    if (p.id === "iassist" && !isIAssistFlow) return false;
    // "Client" tab — a one-off built for a single client. It shows only when the
    // brand opts in (`showClientTab` in brand.json, off by default) and only in the
    // iAssist workflows (5. iAssist and 6. iAssist Appeal, see FLOW_OPTIONS in
    // flowOptions.ts), the same isIAssistFlow flag the "iassist" tab uses.
    if (p.id === "client" && !(BRAND.showClientTab === true && isIAssistFlow)) return false;
    return true;
  }).map(p => {
    if (p.id === "provider") {
      return { ...p, id: p.id as PortalId, label: getProviderPortalLabel(flowType) };
    }
    const baseLabels: Record<PortalId, string> = {
      crm: "HUB / CRM",
      client: "Client",
      patient: "Patient",
      provider: getProviderPortalLabel(flowType),
      iassist: "iAssist",
      analytics: "Workforce",
      insights: "Analytics",
      field: "Field",
      rules: "Rules",
      // The client's own page, so the tab carries the manufacturer's name.
      web: BRAND.manufacturer.name || "Client web page",
      gateway: "Gateway",
    };
    return { ...p, id: p.id as PortalId, label: baseLabels[p.id] };
  });
}

