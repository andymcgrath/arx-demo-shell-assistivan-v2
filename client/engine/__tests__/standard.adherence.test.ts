import { describe, expect, it } from "vitest";
import type { FlowType } from "@/engine/types";
import { statuses, ADHERENCE_STEPS, BI_TRACKER_STEPS, showsBiTracker } from "@/workflows/standard/tracking";
import { menuPaths } from "@/engine/workflow/screens";
import { STANDARD_SCREENS } from "@/workflows/standard/screens";
import { eventFor, triggerRows } from "@/engine/workflow/triggers";
import { definitionFor } from "@/workflows/definitions";
import { stageMapFor } from "@/workflows/stageMaps";
import { ctx, runSteps, startFlow, withFrozenClock, type Step } from "./harness";
import { END_STATES, SCENARIOS } from "./scenarios";

/**
 * The Standard journey's last steps (CLAUDE.md rules 11 and 12): an agent's hand-off after the PA, and the patient's own taps after
 * delivery. Golden paths only send events at the right time, so these send them at the wrong time and expect the machine to ignore
 * them. Re-verification is a labeled placeholder: it records that the screen was seen and does nothing else.
 */
const FLOW: FlowType = "Fax_QS_PA_Approved";
const PHARMACY = { name: "Test Pharmacy" };
const ENROLLED: Step[] = [{ type: "REFERRAL_RECEIVED" }, { type: "INVITE" }, { type: "VERIFY_SMS" }, { type: "VERIFY_OTP" }, { type: "CONFIRM_CONSENT" }];
const PA_SUBMITTED: Step[] = [...ENROLLED, { type: "COMPLETE_BI", result: "coverage_found" }, { type: "SUBMIT_PA" }];
const PA_APPROVED: Step[] = [...PA_SUBMITTED, { type: "APPROVE_PA" }];
const SHIPPING: Step[] = [{ type: "SELECT_PHARMACY", pharmacy: PHARMACY }, { type: "FILL_RX" }, { type: "READY_RX" }, { type: "SHIP_RX" }];
const DELIVERED: Step[] = [...PA_APPROVED, ...SHIPPING, { type: "DELIVER_RX" }];

const ANNOUNCE: Step = { type: "ANNOUNCE_PA_APPROVED" };
const AFTER_DELIVERY: Step[] = [{ type: "VIEW_FIRST_DOSE_EDUCATION" }, { type: "VIEW_ARTICLES" }, { type: "REQUEST_REFILL" }, { type: "ACKNOWLEDGE_REVERIFICATION" }];

const accepts = (actor: ReturnType<typeof startFlow>, step: Step) => actor.getSnapshot().can(step as any);
const at = (steps: Step[], flow: FlowType = FLOW) => {
  const actor = startFlow(flow);
  runSteps(actor, steps);
  return actor;
};

describe("Standard: the agent's hand-off after the PA", () => {
  it("is refused until the PA is approved, and counts once", () => {
    withFrozenClock(() => {
      for (const steps of [[], ENROLLED, PA_SUBMITTED]) expect(accepts(at(steps), ANNOUNCE)).toBe(false);
      expect(accepts(at(PA_APPROVED), ANNOUNCE)).toBe(true);
      expect(accepts(at([...PA_APPROVED, ANNOUNCE]), ANNOUNCE)).toBe(false);
      expect(ctx(at([...PA_APPROVED, ANNOUNCE])).workflowData.paApprovalAnnounced).toBe(true);
    });
  });

  it("gates nothing: the pharmacy is picked and filled without it", () => {
    withFrozenClock(() => {
      expect(accepts(at([...PA_APPROVED, { type: "SELECT_PHARMACY", pharmacy: PHARMACY }]), { type: "FILL_RX" })).toBe(true);
    });
  });

  it("is an agent step: the Trigger panel offers it to the presenter, from the CRM, and sending it works", () => {
    withFrozenClock(() => {
      const actor = at(PA_APPROVED);
      const rows = triggerRows(definitionFor(FLOW)!, ctx(actor).workflowData, stageMapFor(FLOW));
      const row = rows.find((r) => r.event === "ANNOUNCE_PA_APPROVED");
      expect(row).toMatchObject({ kind: "manual", portal: "crm" });
      actor.send(eventFor(row!) as any);
      expect(ctx(actor).workflowData.paApprovalAnnounced).toBe(true);
    });
  });
});

describe("Standard: the patient's steps after delivery", () => {
  it("accepts none of them before the medication is delivered", () => {
    withFrozenClock(() => {
      for (const steps of [[], PA_APPROVED, [...PA_APPROVED, ...SHIPPING]]) {
        const actor = at(steps);
        expect(AFTER_DELIVERY.filter((s) => accepts(actor, s)).map((s) => s.type)).toEqual([]);
      }
    });
  });

  it("accepts each once delivered, in any order, and only once", () => {
    withFrozenClock(() => {
      const delivered = at(DELIVERED);
      expect(AFTER_DELIVERY.filter((s) => accepts(delivered, s))).toEqual(AFTER_DELIVERY);
      const reversed = at([...DELIVERED, ...[...AFTER_DELIVERY].reverse()]);
      expect(AFTER_DELIVERY.filter((s) => accepts(reversed, s))).toEqual([]);
      expect(ctx(reversed).workflowData).toMatchObject({ firstDoseEducationViewed: true, articlesViewed: true, refillRequested: true, reVerificationAcknowledged: true });
    });
  });

  it("changes nothing else: the placeholder only records that it was seen", () => {
    withFrozenClock(() => {
      const before = ctx(at(DELIVERED)).workflowData;
      const after = ctx(at([...DELIVERED, { type: "ACKNOWLEDGE_REVERIFICATION" }])).workflowData;
      const { reVerificationAcknowledged, ...rest } = after;
      expect(reVerificationAcknowledged).toBe(true);
      expect(rest).toEqual(before);
    });
  });

  it("is a Standard-only journey: no other scenario takes these events", () => {
    withFrozenClock(() => {
      for (const flow of ["CoA_DTP", "iAssist_PA_Approved", "Fax_PAP_Audit"] as FlowType[]) {
        const actor = startFlow(flow);
        expect([ANNOUNCE, ...AFTER_DELIVERY].filter((s) => accepts(actor, s))).toEqual([]);
      }
    });
  });

  it("reaches its named end state", () => {
    withFrozenClock(() => {
      const scenario = SCENARIOS.find((s) => s.name === "fax-standard-adherence")!;
      const actor = startFlow(FLOW);
      expect(runSteps(actor, scenario.steps).filter((r) => !r.accepted)).toEqual([]);
      expect(END_STATES[scenario.endsAt](ctx(actor).workflowData)).toBe(true);
    });
  });
});

describe("Standard: what the home and delivered screens track", () => {
  it("lists the three screens in the menu, in order", () => {
    const paths = menuPaths(STANDARD_SCREENS, FLOW);
    const from = paths.indexOf("/articles");
    expect(paths.slice(from, from + 3)).toEqual(["/articles", "/request-refill", "/reverification"]);
  });

  it("shows the BI tracker while BI and the PA run, and not before BI or after approval", () => {
    withFrozenClock(() => {
      expect(showsBiTracker(ctx(at([])).workflowData)).toBe(false);
      expect(showsBiTracker(ctx(at(ENROLLED)).workflowData)).toBe(true);
      expect(showsBiTracker(ctx(at(PA_SUBMITTED)).workflowData)).toBe(true);
      expect(showsBiTracker(ctx(at(PA_APPROVED)).workflowData)).toBe(false);
    });
  });

  it("marks the first open BI step current, and the rest pending", () => {
    withFrozenClock(() => {
      expect(statuses(BI_TRACKER_STEPS, ctx(at(ENROLLED)).workflowData)).toEqual(["current", "pending"]);
      const bi = ctx(at([...ENROLLED, { type: "COMPLETE_BI", result: "coverage_found" }])).workflowData;
      expect(statuses(BI_TRACKER_STEPS, bi)).toEqual(["done", "current"]);
      expect(BI_TRACKER_STEPS[1].pill?.(ctx(at(PA_SUBMITTED)).workflowData)).toBeNull();
    });
  });

  it("marks each adherence step done as the patient takes it", () => {
    withFrozenClock(() => {
      expect(statuses(ADHERENCE_STEPS, ctx(at(DELIVERED)).workflowData)).toEqual(["current", "pending", "pending"]);
      const some = ctx(at([...DELIVERED, { type: "VIEW_ARTICLES" }])).workflowData;
      expect(statuses(ADHERENCE_STEPS, some)).toEqual(["current", "done", "pending"]);
      const all = ctx(at([...DELIVERED, ...AFTER_DELIVERY])).workflowData;
      expect(statuses(ADHERENCE_STEPS, all)).toEqual(["done", "done", "done"]);
    });
  });
});
