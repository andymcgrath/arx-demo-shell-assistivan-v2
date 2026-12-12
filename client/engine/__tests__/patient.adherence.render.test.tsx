// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { switchWorkflow, useActorStore } from "@/engine/actorSingleton";
import { WorkflowProvider } from "@/engine/WorkflowProvider";
import { useDemoStore } from "@/store/demoStore";
import PatientPortal from "@/portals/patient/index";
import { ctx, startFlow } from "./harness";

vi.hoisted(() => {
  vi.useFakeTimers({ now: new Date("2026-01-15T12:00:00.000Z"), toFake: ["Date"] });
});

/**
 * The Standard patient's home while BI runs, and the delivered screen's steps after delivery, tapped through in the real
 * portal. Re-verification stays a labeled placeholder.
 */
const ENROLLED = [{ type: "REFERRAL_RECEIVED" }, { type: "INVITE" }, { type: "VERIFY_SMS" }, { type: "VERIFY_OTP" }, { type: "CONFIRM_CONSENT" }];
const DELIVERED = [
  ...ENROLLED,
  { type: "COMPLETE_BI", result: "coverage_found" }, { type: "SUBMIT_PA" }, { type: "APPROVE_PA" },
  { type: "SELECT_PHARMACY", pharmacy: { name: "Test Pharmacy" } }, { type: "FILL_RX" }, { type: "READY_RX" }, { type: "SHIP_RX" }, { type: "DELIVER_RX" },
];

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-01-15T12:00:00.000Z") });
  sessionStorage.clear();
  Element.prototype.scrollTo = () => {};
  Element.prototype.scrollIntoView = () => {};
  (window as any).scrollTo = () => {};
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function mount(steps: { type: string; [k: string]: unknown }[]) {
  const actor = startFlow("Fax_QS_PA_Approved");
  for (const { type, ...payload } of steps) actor.send({ type, ...payload } as any);
  useDemoStore.setState({ flowType: "Fax_QS_PA_Approved" } as any);
  switchWorkflow("Fax_QS_PA_Approved");
  useActorStore.getState().setActor(actor as any);
  render(
    <WorkflowProvider>
      <PatientPortal />
    </WorkflowProvider>,
  );
  return actor;
}

describe("Standard home while BI runs", () => {
  it("shows the benefits tracker with the first check current", () => {
    mount(ENROLLED);
    expect(screen.getByText("We're reviewing your benefits and coverage")).toBeTruthy();
    expect(screen.getByText("Coverage determination")).toBeTruthy();
    expect(screen.getByText("Prior authorization check")).toBeTruthy();
  });

  it("says when the PA is submitted, and the tracker is gone once the PA is approved", () => {
    cleanup();
    mount([...ENROLLED, { type: "COMPLETE_BI", result: "coverage_found" }, { type: "SUBMIT_PA" }]);
    expect(screen.getByText("We're reviewing your benefits and coverage")).toBeTruthy();
    cleanup();
    mount([...ENROLLED, { type: "COMPLETE_BI", result: "coverage_found" }, { type: "SUBMIT_PA" }, { type: "APPROVE_PA" }]);
    expect(screen.queryByText("We're reviewing your benefits and coverage")).toBeNull();
  });
});

describe("Standard delivered screen", () => {
  it("takes the first-dose guide, the articles, the refill, and the re-verification placeholder", () => {
    const actor = mount(DELIVERED);
    expect(screen.getByText("Staying on track")).toBeTruthy();

    // The guide opens and the case records it. With no brand video configured the guide is a labeled sample.
    fireEvent.click(screen.getByText("First dose education"));
    expect(ctx(actor).workflowData.firstDoseEducationViewed).toBe(true);
    expect(screen.getByText("Sample first-dose video (placeholder)")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Close guide"));

    // Opening an article counts, and Back returns to the delivered screen.
    fireEvent.click(screen.getByText("Ongoing support"));
    expect(screen.getByText("Tips on staying on therapy and managing side effects.")).toBeTruthy();
    fireEvent.click(screen.getByText("Managing common side effects"));
    expect(ctx(actor).workflowData.articlesViewed).toBe(true);
    fireEvent.click(screen.getByLabelText("Back to articles"));
    fireEvent.click(screen.getByLabelText("Go back"));
    expect(screen.getByText("Staying on track")).toBeTruthy();

    // A refill names the pharmacy that filled the case.
    fireEvent.click(screen.getByText("Refills and monitoring"));
    expect(screen.getByText("Ships from Test Pharmacy")).toBeTruthy();
    fireEvent.click(screen.getByText("Request refill"));
    expect(ctx(actor).workflowData.refillRequested).toBe(true);
    expect(screen.getByText("Refill requested")).toBeTruthy();
    fireEvent.click(screen.getByText("Done"));

    // The placeholder keeps its label, and "Got it" records the visit and returns.
    fireEvent.click(screen.getByText("Insurance check-ins"));
    expect(screen.getByText("Placeholder")).toBeTruthy();
    fireEvent.click(screen.getByText("Got it"));
    expect(ctx(actor).workflowData.reVerificationAcknowledged).toBe(true);
    expect(screen.getByText("Staying on track")).toBeTruthy();
  });
});
