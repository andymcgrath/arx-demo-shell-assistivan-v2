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
 * The Triage intake as the patient taps through it (Standard). The PA-approved screen's button opens the first question, each
 * answer goes to the machine, and the next screen is the one the workflow's screen list names.
 */
const APPROVED = [
  { type: "REFERRAL_RECEIVED" }, { type: "INVITE" }, { type: "VERIFY_SMS" }, { type: "VERIFY_OTP" }, { type: "CONFIRM_CONSENT" },
  { type: "COMPLETE_BI", result: "coverage_found" }, { type: "SUBMIT_PA" }, { type: "APPROVE_PA" },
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

function mount() {
  const actor = startFlow("Fax_QS_PA_Approved");
  for (const { type, ...payload } of APPROVED) actor.send({ type, ...payload } as any);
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

describe("Standard Triage intake screens", () => {
  it("walks medications, allergies, and the pharmacist question, and records each answer", () => {
    const actor = mount();
    fireEvent.click(screen.getByText("Schedule delivery now"));
    expect(screen.getByText("Are you taking any other medications?")).toBeTruthy();

    // A suggestion chip becomes an entry, and Continue sends it.
    fireEvent.click(screen.getByText("+ Pain reliever"));
    fireEvent.click(screen.getByText("Continue"));
    expect(ctx(actor).workflowData).toMatchObject({ additionalMedicationsReviewed: true, additionalMedications: ["Pain reliever"] });
    expect(screen.getByText("Do you have any allergies?")).toBeTruthy();

    // Continuing with nothing entered means "none", and still counts as asked.
    fireEvent.click(screen.getByText("I have no known allergies"));
    expect(ctx(actor).workflowData).toMatchObject({ allergiesReviewed: true, allergies: [] });
    expect(screen.getByText("Would you like to speak with a pharmacist?")).toBeTruthy();

    // Continue waits for an answer.
    expect((screen.getByText("Continue").closest("button") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByText("Yes, I'd like to talk to a pharmacist"));
    fireEvent.click(screen.getByText("Continue"));
    expect(ctx(actor).workflowData).toMatchObject({ pharmacistConsultAnswered: true, pharmacistConsultRequested: true });
    // The next screen in the list is the delivery address.
    expect(screen.queryByText("Would you like to speak with a pharmacist?")).toBeNull();
  });

  it("does not add the same entry twice, and removes one on request", () => {
    mount();
    fireEvent.click(screen.getByText("Schedule delivery now"));
    fireEvent.click(screen.getByText("+ Pain reliever"));
    expect(screen.queryByText("+ Pain reliever")).toBeNull();
    fireEvent.click(screen.getByLabelText("Remove Pain reliever"));
    expect(screen.getByText("+ Pain reliever")).toBeTruthy();
  });
});
