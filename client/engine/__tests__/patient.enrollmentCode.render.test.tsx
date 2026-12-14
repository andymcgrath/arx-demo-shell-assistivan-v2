// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { switchWorkflow, useActorStore } from "@/engine/actorSingleton";
import { WorkflowProvider } from "@/engine/WorkflowProvider";
import { PortalRouter } from "@/lib/portalRouter";
import { useDemoStore } from "@/store/demoStore";
import { usePatientStore } from "@/store/patientStore";
import { skinFor } from "@/shell/skin";
import type { ViewId } from "@/brand/schema";
import { DEFAULT_PHARMACY_PHONE, lastFourDigits, pharmacyPhone } from "@/portals/patient/lib/enrollmentCode";
import { startFlow } from "./harness";

/**
 * The first enrollment code screen. There is no phone-number step, so the code goes to the number on file. The screen shows
 * the last four digits from the patient store, never the full number, and a "Wrong number?" line with the support number.
 */

const FULL = "(555) 310-0123";

beforeEach(() => {
  sessionStorage.clear();
  Element.prototype.scrollTo = () => {};
  (window as any).scrollTo = () => {};
  const actor = startFlow("CoA_DTP");
  switchWorkflow("CoA_DTP");
  useActorStore.getState().setActor(actor as any);
  useDemoStore.setState({ flowType: "CoA_DTP" } as any);
  usePatientStore.setState({ phone: FULL } as any);
});

afterEach(cleanup);

function mount(view: ViewId) {
  const Screen = skinFor(view).OTPVerification;
  return render(
    <WorkflowProvider>
      <PortalRouter initialPath="/start">
        <Screen />
      </PortalRouter>
    </WorkflowProvider>,
  );
}

// The patient view joins this list in step 5.
describe.each<ViewId>(["full"])("%s view: enrollment code screen", (view) => {
  it("shows the last four digits from the patient store and never the full number", () => {
    const { container } = mount(view);
    expect(screen.getByText(/by text to the number ending in 0123\./)).toBeTruthy();
    const text = container.textContent ?? "";
    expect(text).not.toContain(FULL);
    expect(text).not.toContain("5553100123");
    expect(text).not.toContain("310-0123");
  });

  it("follows the number in the store", () => {
    usePatientStore.setState({ phone: "(555) 310-4200" } as any);
    mount(view);
    expect(screen.getByText(/number ending in 4200\./)).toBeTruthy();
  });

  it("has eight code boxes, Resend code, a back arrow, and the support line", () => {
    mount(view);
    expect(screen.getAllByRole("textbox")).toHaveLength(8);
    expect(screen.getByText("Resend code")).toBeTruthy();
    expect(screen.getByLabelText("Go back")).toBeTruthy();
    expect(screen.getByText(/Wrong number\? Call us at/)).toBeTruthy();
    expect(screen.getByText(DEFAULT_PHARMACY_PHONE)).toBeTruthy();
  });

  it("asks for no phone number", () => {
    mount(view);
    expect(screen.queryByLabelText("Phone number")).toBeNull();
    expect(screen.queryByText("Get verification code")).toBeNull();
  });
});

describe("enrollment code helpers", () => {
  it("lastFourDigits keeps four digits only", () => {
    expect(lastFourDigits("(555) 310-0123")).toBe("0123");
    expect(lastFourDigits("123")).toBe("");
  });

  it("pharmacyPhone uses the assigned pharmacy's number, else the default", () => {
    expect(pharmacyPhone({ name: "A", phone: "(407) 555-0142" })).toBe("(407) 555-0142");
    expect(pharmacyPhone({ name: "A" })).toBe(DEFAULT_PHARMACY_PHONE);
    expect(pharmacyPhone(null)).toBe(DEFAULT_PHARMACY_PHONE);
  });
});
