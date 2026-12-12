// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { getWorkflowActor, switchWorkflow } from "@/engine/actorSingleton";
import { WorkflowProvider } from "@/engine/WorkflowProvider";
import { useDemoStore } from "@/store/demoStore";
import PatientPortal from "@/portals/patient/index";
import { useStageJump } from "@/shell/useStageJump";
import { useTriggerRows } from "@/shell/useTriggerRows";
import { ctx } from "./harness";

vi.hoisted(() => {
  vi.useFakeTimers({ now: new Date("2026-01-15T12:00:00.000Z"), toFake: ["Date"] });
});

/**
 * Two fixes from the arx-demo-patient fork, checked against main. The fork's patient portal left the phone on a screen the
 * patient had tapped onto when the operator drove the case from the shell, so the rail moved on and the phone stayed frozen
 * (its `forceNav`). And its phase jump had to land the phone on the right screen (RESET plus replay).
 *
 * The operator here is the shell's own controls: `useTriggerRows().fire` is what the Trigger panel and the rail's Next send
 * with, and `useStageJump` is what the rail's jump and Back use.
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

function Operator() {
  const { rows, fire } = useTriggerRows();
  const jump = useStageJump();
  return (
    <div>
      {rows
        .filter((r) => r.kind !== "system")
        .map((r) => (
          <button key={r.event + (r.stage ?? "")} onClick={() => fire(r)}>
            fire {r.event}
          </button>
        ))}
      <button onClick={() => jump(3)}>jump to stage 3</button>
    </div>
  );
}

function mount(steps: { type: string; [k: string]: unknown }[]) {
  // The shell's controls act on the running machine (getWorkflowActor), so the test plays on that one too.
  useDemoStore.setState({ flowType: "Fax_QS_PA_Approved" } as any);
  switchWorkflow("Fax_QS_PA_Approved");
  const actor = getWorkflowActor();
  actor.send({ type: "RESET" } as any);
  for (const { type, ...payload } of steps) actor.send({ type, ...payload } as any);
  render(
    <WorkflowProvider>
      <PatientPortal />
      <Operator />
    </WorkflowProvider>,
  );
  return actor;
}

const ADDRESS = "Where do you want to receive your shipment?";
const TRACKER = "Your first fill order is being processed";

describe("operator-driven moves while the patient sits on a screen they tapped onto", () => {
  it("moves the phone when the shell fires a step, not only when the patient taps", () => {
    const actor = mount(APPROVED);
    // The patient taps through the intake and lands on the address form, a screen the portal keeps them on.
    fireEvent.click(screen.getByText("Schedule delivery now"));
    fireEvent.click(screen.getByText("I don't take any others"));
    fireEvent.click(screen.getByText("I have no known allergies"));
    fireEvent.click(screen.getByText("No thanks, I'm all set"));
    fireEvent.click(screen.getByText("Continue"));
    expect(screen.getByText(ADDRESS)).toBeTruthy();

    // The presenter picks the pharmacy and starts the fill from the shell. The case is now being filled.
    fireEvent.click(screen.getByText("fire SELECT_PHARMACY"));
    fireEvent.click(screen.getByText("fire FILL_RX"));
    expect(ctx(actor).workflowData.pharmacyStatus).toBe("processing");
    // The phone follows. It does not stay frozen on the address form.
    expect(screen.queryByText(ADDRESS)).toBeNull();
    expect(screen.getByText(TRACKER)).toBeTruthy();
  });

  it("still lets the patient sit on the screen they tapped onto when nothing is fired from the shell", () => {
    const actor = mount(APPROVED);
    fireEvent.click(screen.getByText("Schedule delivery now"));
    fireEvent.click(screen.getByText("I don't take any others"));
    fireEvent.click(screen.getByText("I have no known allergies"));
    fireEvent.click(screen.getByText("No thanks, I'm all set"));
    fireEvent.click(screen.getByText("Continue"));
    // A change the patient's own phone does not cause (a timer, a background step) leaves them where they are.
    act(() => {
      actor.send({ type: "SELECT_PHARMACY", pharmacy: { name: "Test Pharmacy" } } as any);
    });
    expect(screen.getByText(ADDRESS)).toBeTruthy();
  });
});

describe("a jump from the rail", () => {
  it("lands the phone on the screen for the stage, from a screen the patient had tapped onto", () => {
    const actor = mount(APPROVED);
    fireEvent.click(screen.getByText("Schedule delivery now"));
    expect(screen.getByText("Are you taking any other medications?")).toBeTruthy();
    fireEvent.click(screen.getByText("jump to stage 3"));
    expect(ctx(actor).workflowData.paStatus).toBe("none");
    expect(screen.queryByText("Are you taking any other medications?")).toBeNull();
  });
});
