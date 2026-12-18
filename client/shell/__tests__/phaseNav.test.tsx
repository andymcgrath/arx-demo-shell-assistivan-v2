// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { getWorkflowActor, switchWorkflow, useActorStore } from "@/engine/actorSingleton";
import { WorkflowProvider } from "@/engine/WorkflowProvider";
import { derivePatientRoute } from "@/engine/WorkflowEngine";
import { journeyAt } from "@/engine/workflow/journey";
import { definitionFor } from "@/workflows/definitions";
import { ctx, startFlow } from "@/engine/__tests__/harness";
import { useTriggerRows } from "@/shell/useTriggerRows";
import PhaseNav from "@/shell/PhaseNav";
import StepExplainer from "@/shell/StepExplainer";
import { useDemoStore } from "@/store/demoStore";
import { stageList } from "@/shell/stageJump";

/**
 * The phase rail as a client uses it: see where the case is, press Next to send the step that moves it on or be told what
 * to do on the phone, press Back or a stage to jump.
 */

let actor: ReturnType<typeof getWorkflowActor>;
// A jump resets the case, which replaces the running actor, so read whichever one is current.
const data = () => ((useActorStore.getState().actor as any).getSnapshot().context as any).workflowData;

beforeEach(() => {
  useDemoStore.setState({ flowType: "Fax_QS_PA_Approved" });
  vi.useFakeTimers({ now: new Date("2026-01-15T12:00:00.000Z") });
  sessionStorage.clear();
  // The app's own actor, so a jump (which resets it) acts on the one the rail reads.
  switchWorkflow("Fax_QS_PA_Approved");
  actor = getWorkflowActor();
  actor.send({ type: "RESET" } as any);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const mount = () =>
  render(
    <WorkflowProvider>
      <PhaseNav />
    </WorkflowProvider>,
  );
const next = () => screen.getByRole("button", { name: /^Next/ }) as HTMLButtonElement;
const skip = () => screen.getByRole("button", { name: /^Skip/ }) as HTMLButtonElement;
const back = () => screen.getByRole("button", { name: /^Back/ }) as HTMLButtonElement;

describe("phase rail", () => {
  it("lists the journey's phases and marks the first step the case is on", () => {
    mount();
    for (const name of ["Point", "Enrollment", "Benefits", "Triage", "Adherence", "Re-verification"]) expect(screen.getByText(name)).toBeTruthy();
    expect(screen.getByText("phase 1 of 6")).toBeTruthy();
    expect(screen.getByText("Point of prescription")).toBeTruthy();
    expect(screen.getByText(/you are here/)).toBeTruthy();
    expect(back().disabled).toBe(true);
  });

  it("Next sends the referral, then the invite, then waits for the patient and says where on the phone", () => {
    mount();
    expect(next().disabled).toBe(false);
    fireEvent.click(next());
    expect(data().enrollmentStatus).not.toBe("none");
    // The invite is the back office's too.
    fireEvent.click(next());
    expect(data().enrollmentInviteSent).toBe(true);
    // Now the patient's turn: Next gives way to Skip, and the rail still says what the patient would do.
    expect(screen.queryByRole("button", { name: /^Next/ })).toBeNull();
    expect(skip().disabled).toBe(false);
    expect(screen.getByText(/Continue on the phone/)).toBeTruthy();
  });

  it("Skip on Consent sends the patient's steps as machine events, lands on Patient enrolled, and moves the phone", () => {
    mount();
    fireEvent.click(next());
    fireEvent.click(next());
    expect(data().consentStatus).not.toBe("confirmed");
    const nonce = useDemoStore.getState().forceNavNonce;
    fireEvent.click(skip());
    // The text, the code and the consent all count as done, through the machine.
    expect(data().smsVerified).toBe(true);
    expect(data().otpVerified).toBe(true);
    expect(data().consentStatus).toBe("confirmed");
    // "Patient enrolled" is done the moment consent is confirmed, so the whole Enrollment phase completes and the rail moves on to
    // Benefits. The phone follows (the same signal an undo or a Trigger step sends).
    const enrollment = journeyAt(definitionFor("Fax_QS_PA_Approved")!.journey!, data()).phases[1];
    expect(enrollment.steps.map((s) => s.status)).toEqual(["done", "done", "done"]);
    expect(screen.getByText("phase 3 of 6")).toBeTruthy();
    expect(useDemoStore.getState().forceNavNonce).toBeGreaterThan(nonce);
    // The phone's screen is the one the patient reaches by tapping through, not a copy of it.
    const tapped = startFlow("Fax_QS_PA_Approved");
    for (const [type, portal] of [["REFERRAL_RECEIVED", "crm"], ["INVITE", "crm"], ["VERIFY_SMS", "patient"], ["VERIFY_OTP", "patient"], ["CONFIRM_CONSENT", "patient"]]) tapped.send({ type, portal } as any);
    expect(derivePatientRoute({ workflowData: data() } as any)).toBe(derivePatientRoute(ctx(tapped) as any));
    tapped.stop();
  });

  it("tapping on the phone works as before: Skip then sends only what is left", () => {
    mount();
    fireEvent.click(next());
    fireEvent.click(next());
    act(() => void actor.send({ type: "VERIFY_SMS", portal: "patient" } as any));
    fireEvent.click(skip());
    expect(data().otpVerified).toBe(true);
    expect(data().consentStatus).toBe("confirmed");
  });

  it("opens the BI stage for the client and moves the stage when the result lands", () => {
    mount();
    for (const event of ["REFERRAL_RECEIVED", "INVITE", "VERIFY_SMS", "VERIFY_OTP", "CONFIRM_CONSENT"]) act(() => void actor.send({ type: event, portal: "crm" } as any));
    expect(data().biStatus).toBe("running");
    expect(next().textContent).toContain("Next");
    fireEvent.click(next());
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(data().biStatus).toBe("complete");
  });

  it("stops on the PA decision: the first Next sends only the submission, the second sends the decision", () => {
    render(
      <WorkflowProvider>
        <PhaseNav />
        <StepExplainer />
      </WorkflowProvider>,
    );
    const panel = () => screen.getByRole("complementary", { name: "Behind the scenes" });
    const currentStep = () => panel().querySelector('[aria-current="step"]')?.textContent ?? "";
    for (const event of ["REFERRAL_RECEIVED", "INVITE", "VERIFY_SMS", "VERIFY_OTP", "CONFIRM_CONSENT"]) act(() => void actor.send({ type: event, portal: "crm" } as any));
    fireEvent.click(next());
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(data().biStatus).toBe("complete");
    expect(currentStep()).toContain("Prior authorization check");
    const route = derivePatientRoute({ workflowData: data() } as any);

    // First Next: the provider's submission only. The decision is not sent, and the highlight moves to PA decision.
    fireEvent.click(next());
    expect(data().paStatus).toBe("submitted");
    expect(currentStep()).toContain("PA decision");
    expect(currentStep()).toContain("A denial stops the Standard scenario here");
    // The phone does not change.
    expect(derivePatientRoute({ workflowData: data() } as any)).toBe(route);

    // Second Next: the agent opens the PA stage and the machine decides after its delay.
    fireEvent.click(next());
    expect(data().paStatus).toBe("submitted");
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(data().paStatus).toBe("approved");
    expect(panel().textContent).toContain("Triage");
    expect(currentStep()).toContain("PA approval announced");
  });

  it("a phase icon jumps the case there, and Back goes one step back", () => {
    mount();
    fireEvent.click(screen.getByRole("button", { name: "Jump to Benefits investigation" }));
    expect(data().consentStatus).toBe("confirmed");
    expect(screen.getByText("phase 3 of 6")).toBeTruthy();
    const done = () => data().biStatus;
    expect(done()).not.toBe("complete");
    fireEvent.click(back());
    expect(screen.getByText("phase 2 of 6")).toBeTruthy();
  });

  it("a workflow with no journey gets the stage ladder", () => {
    useDemoStore.setState({ flowType: "Fax_PAP_Audit" });
    switchWorkflow("Fax_PAP_Audit");
    actor = getWorkflowActor();
    actor.send({ type: "RESET" } as any);
    mount();
    const stages = stageList("Fax_PAP_Audit", undefined);
    for (const { label } of stages) expect(screen.getByText(label)).toBeTruthy();
    expect(screen.getByText(`Stage 1 of ${stages.length}`)).toBeTruthy();
    fireEvent.click(screen.getByTitle(`Jump to ${stages[3].label}`));
    expect(screen.getByText(`Stage 4 of ${stages.length}`)).toBeTruthy();
  });
});

describe("Skip edge cases", () => {
  const consentTurn = () => {
    fireEvent.click(next());
    fireEvent.click(next());
  };

  it("Skip is not offered before the HCP step has fired: Next is the button until the invite is out", () => {
    mount();
    expect(screen.queryByRole("button", { name: /^Skip/ })).toBeNull();
    fireEvent.click(next());
    // The referral is in, the invite is still the back office's.
    expect(screen.queryByRole("button", { name: /^Skip/ })).toBeNull();
    fireEvent.click(next());
    expect(skip().disabled).toBe(false);
  });

  it("Back after Skip replays real forward events one step behind", () => {
    mount();
    consentTurn();
    fireEvent.click(skip());
    expect(data().consentStatus).toBe("confirmed");
    fireEvent.click(back());
    // One step behind: the consent is undone, what came before it is not.
    expect(data().consentStatus).not.toBe("confirmed");
    expect(data().enrollmentInviteSent).toBe(true);
    expect(data().smsVerified).toBe(true);
    // The rail is back on the patient's turn, so Skip is on offer again and finishes what is left.
    fireEvent.click(skip());
    expect(data().consentStatus).toBe("confirmed");
  });

  it("Reset clears a Skipped step like any other", () => {
    mount();
    consentTurn();
    fireEvent.click(skip());
    expect(data().consentStatus).toBe("confirmed");
    act(() => {
      useDemoStore.getState().resetDemo();
      useActorStore.getState().actor.send({ type: "RESET" } as any);
    });
    expect(data().consentStatus).not.toBe("confirmed");
    expect(data().smsVerified).toBeFalsy();
    expect(data().enrollmentStatus).toBe("none");
    expect(screen.queryByRole("button", { name: /^Skip/ })).toBeNull();
    expect(next().disabled).toBe(false);
  });

  it("a rejected precondition stops Skip, leaves the case where it is, and says which event was refused", () => {
    const { result } = renderHook(() => useTriggerRows(), { wrapper: WorkflowProvider });
    const before = JSON.stringify(result.current.data);
    const nonce = useDemoStore.getState().forceNavNonce;
    // The consent cannot be given before the patient is invited: the workflow refuses it.
    act(() => result.current.skip({ events: [{ type: "CONFIRM_CONSENT", portal: "patient" }] }));
    expect(JSON.stringify(result.current.data)).toBe(before);
    expect(result.current.skipNote).toMatch(/refused CONFIRM_CONSENT/);
    expect(useDemoStore.getState().forceNavNonce).toBe(nonce);
    // The note is about that Skip only. The next step clears it, so it never hides what the rail says afterwards.
    const row = result.current.rows.find((r) => r.event === "REFERRAL_RECEIVED")!;
    act(() => result.current.fire(row));
    expect(result.current.skipNote).toBe("");
  });
});

describe("the PA stop: Back, Skip, Reset and Next edges", () => {
  const mountWithPanel = () =>
    render(
      <WorkflowProvider>
        <PhaseNav />
        <StepExplainer />
      </WorkflowProvider>,
    );
  const currentStep = () => screen.getByRole("complementary", { name: "Behind the scenes" }).querySelector('[aria-current="step"]')?.textContent ?? "";
  const consented = () => {
    for (const event of ["REFERRAL_RECEIVED", "INVITE", "VERIFY_SMS", "VERIFY_OTP", "CONFIRM_CONSENT"]) act(() => void actor.send({ type: event, portal: "crm" } as any));
  };
  /** Consented, BI complete, PA submitted, decision not yet sent. */
  const submitted = () => {
    consented();
    fireEvent.click(next());
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    fireEvent.click(next());
    expect(data().paStatus).toBe("submitted");
  };

  it("Back from the PA decision returns to the PA check by replaying real events", () => {
    mountWithPanel();
    submitted();
    expect(currentStep()).toContain("PA decision");
    fireEvent.click(back());
    expect(data().biStatus).toBe("complete");
    expect(data().paStatus).toBe("none");
    expect(currentStep()).toContain("Prior authorization check");
    // The same Next goes forward again.
    fireEvent.click(next());
    expect(data().paStatus).toBe("submitted");
    expect(currentStep()).toContain("PA decision");
  });

  it("a Skip sent while the PA is submitted is refused and cannot run ahead of the decision", () => {
    const { result } = renderHook(() => useTriggerRows(), { wrapper: WorkflowProvider });
    consented();
    act(() => void actor.send({ type: "VIEW_STAGE", portal: "crm", stage: "BI" } as any));
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    act(() => void actor.send({ type: "SUBMIT_PA", portal: "provider" } as any));
    expect(result.current.data.paStatus).toBe("submitted");
    const before = JSON.stringify(result.current.data);
    // The triage intake needs an approved PA, so the workflow refuses it and the case stays where it is.
    act(() => result.current.skip({ events: [{ type: "SUBMIT_ADDITIONAL_MEDICATIONS", portal: "patient", medications: [] }] }));
    expect(JSON.stringify(result.current.data)).toBe(before);
    expect(result.current.skipNote).toMatch(/refused SUBMIT_ADDITIONAL_MEDICATIONS/);
  });

  it("the rail offers Next, not Skip, between the submission and the decision", () => {
    mountWithPanel();
    submitted();
    expect(screen.queryByRole("button", { name: /^Skip/ })).toBeNull();
    expect(next().disabled).toBe(false);
  });

  it("Reset while the PA is submitted clears it and puts the rail back at the start", () => {
    mountWithPanel();
    submitted();
    act(() => {
      useDemoStore.getState().resetDemo();
      useActorStore.getState().actor.send({ type: "RESET" } as any);
    });
    expect(data().paStatus).toBe("none");
    expect(data().biStatus).toBe("none");
    expect(currentStep()).toContain("Prescription");
  });

  it("Next while BI is not complete does not send SUBMIT_PA", () => {
    mountWithPanel();
    consented();
    expect(data().biStatus).toBe("running");
    expect(useActorStore.getState().actor.getSnapshot().can({ type: "SUBMIT_PA", portal: "provider" } as any)).toBe(false);
    fireEvent.click(next());
    // The click opened the BI stage. It did not submit the PA.
    expect(data().paStatus).toBe("none");
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(data().biStatus).toBe("complete");
    expect(data().paStatus).toBe("none");
  });
});
