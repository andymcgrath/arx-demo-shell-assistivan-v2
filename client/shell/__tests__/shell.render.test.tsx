// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import type { ViewId } from "@/brand/schema";

/**
 * The shell header in each view. With the real brand (no `enabledViews`) it must look as it did before views existed.
 * With a brand that enables both views, the patient view shows the patient portal alone, with no layout buttons,
 * and the toggle switches between them.
 */

let enabledViews: ViewId[] | undefined;

vi.mock("@/brand", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/brand")>();
  return { ...real, BRAND: new Proxy(real.BRAND, { get: (t, k) => (k === "enabledViews" ? enabledViews : (t as any)[k]) }) };
});

const FIXED_NOW = new Date("2026-01-15T12:00:00.000Z");

beforeEach(() => {
  vi.useFakeTimers({ now: FIXED_NOW });
  vi.resetModules();
  sessionStorage.clear();
  Element.prototype.scrollTo = () => {};
  Element.prototype.scrollIntoView = () => {};
  (window as any).scrollTo = () => {};
  (window as any).ResizeObserver = class {
    observe() {}
    disconnect() {}
    unobserve() {}
  };
  enabledViews = undefined;
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

async function mountShell(view?: ViewId) {
  // Imported after resetModules so the shell, the provider, and the stores share one copy of each.
  const { WorkflowProvider } = await import("@/engine/WorkflowProvider");
  const { default: DemoShell } = await import("@/shell/DemoShell");
  const { useDemoStore: store } = await import("@/store/demoStore");
  if (view) store.setState({ view });
  return render(
    <MemoryRouter initialEntries={["/hub"]}>
      <WorkflowProvider>
        <DemoShell />
      </WorkflowProvider>
    </MemoryRouter>,
  );
}

/** The patient view has no portal tabs. The header names the demo, and the one portal is the patient's. */
const onlyPatient = (container: HTMLElement) => !header(container).querySelector("nav") && /Patient Portal Demo/.test(header(container).textContent ?? "");
const tabLabels = (nav: HTMLElement) => within(nav).getAllByRole("button").map((b) => b.textContent?.trim());
const header = (c: HTMLElement) => c.querySelector("header") as HTMLElement;
const layoutButtons = (c: HTMLElement) => ["Single", "Split 2", "Split 3"].map((t) => c.querySelector(`button[title="${t}"]`));

// The first import loads every portal, which is slow.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

describe("shell header, brand without enabledViews", () => {
  it("shows every portal tab, the layout buttons, and no toggle", async () => {
    const { container } = await mountShell();
    const tabs = tabLabels(header(container).querySelector("nav") as HTMLElement);
    expect(tabs).toContain("HUB / CRM");
    expect(tabs).toContain("Patient");
    expect(tabs.length).toBeGreaterThan(2);
    expect(layoutButtons(container).every(Boolean)).toBe(true);
    expect(screen.queryByRole("switch", { name: "Patient view" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Trigger/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Presenter/ })).toBeNull();
    // No phase rail, and the header keeps its step bar.
    expect(screen.queryByRole("complementary", { name: "Your journey" })).toBeNull();
    expect(header(container).textContent).toContain("Referral Received");
  });
});

describe("shell header, brand that enables both views", () => {
  beforeEach(() => {
    enabledViews = ["full", "patient"];
  });

  it("shows the toggle in the full view, with every tab", async () => {
    const { container } = await mountShell("full");
    expect(screen.getByRole("switch", { name: "Patient view" }).getAttribute("aria-checked")).toBe("false");
    expect(tabLabels(header(container).querySelector("nav") as HTMLElement)).toContain("HUB / CRM");
    expect(layoutButtons(container).every(Boolean)).toBe(true);
    expect(screen.queryByRole("button", { name: /Trigger/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Presenter/ })).toBeNull();
    expect(screen.queryByRole("complementary", { name: "Your journey" })).toBeNull();
  });

  it("shows the patient portal alone in the patient view, with no layout buttons", async () => {
    const { container } = await mountShell("patient");
    expect(onlyPatient(container)).toBe(true);
    expect(layoutButtons(container).some(Boolean)).toBe(false);
    expect(screen.getByRole("switch", { name: "Patient view" }).getAttribute("aria-checked")).toBe("true");
    // The client drives it with the phase rail. The Trigger panel is a presenter tool, off until switched on.
    expect(screen.getByRole("complementary", { name: "Your journey" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Trigger/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Presenter/ }));
    expect(screen.getByRole("button", { name: /Trigger/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Presenter/ }));
    expect(screen.queryByRole("button", { name: /Trigger/ })).toBeNull();
    // The rail replaces the header's step bar.
    expect(header(container).textContent).not.toContain("Referral Received");
  });

  it("switches view with the toggle and keeps the machine's progress", async () => {
    const { container } = await mountShell("full");
    const { getWorkflowActor } = await import("@/engine/actorSingleton");
    const before = JSON.stringify((getWorkflowActor().getSnapshot().context as any).workflowData);
    fireEvent.click(screen.getByRole("switch", { name: "Patient view" }));
    expect(onlyPatient(container)).toBe(true);
    fireEvent.click(screen.getByRole("switch", { name: "Patient view" }));
    expect(tabLabels(header(container).querySelector("nav") as HTMLElement)).toContain("HUB / CRM");
    expect(JSON.stringify((getWorkflowActor().getSnapshot().context as any).workflowData)).toBe(before);
  });

  it("puts the toggle right beside the demo picker", async () => {
    const { container } = await mountShell("full");
    const picker = header(container).querySelector("select") as HTMLElement;
    const toggle = screen.getByRole("switch", { name: "Patient view" });
    expect(picker.parentElement?.nextElementSibling).toBe(toggle);
  });

  it("keeps the view when the demo changes", async () => {
    const { container } = await mountShell("patient");
    const { useDemoStore } = await import("@/store/demoStore");
    const picker = header(container).querySelector("select") as HTMLSelectElement;
    const other = Array.from(picker.options).find((o) => o.value !== picker.value)!;
    fireEvent.change(picker, { target: { value: other.value } });
    expect(useDemoStore.getState().demoId).toBe(other.value);
    expect(useDemoStore.getState().view).toBe("patient");
    expect(onlyPatient(container)).toBe(true);
  });

  it("keeps the view on Reset All and on a stage jump", async () => {
    const { container } = await mountShell("patient");
    const { useDemoStore } = await import("@/store/demoStore");
    fireEvent.click(within(header(container)).getByRole("button", { name: /Reset/ }));
    fireEvent.click(screen.getByText("Reset All"));
    expect(useDemoStore.getState().view).toBe("patient");
    fireEvent.click(within(header(container)).getByRole("button", { name: /Reset/ }));
    fireEvent.click(screen.getByText(/Stage 2:/));
    expect(useDemoStore.getState().view).toBe("patient");
    expect(onlyPatient(container)).toBe(true);
  });

  it("shows the behind-the-scenes panel in the patient view only, and says what is happening behind the current step", async () => {
    // A Standard case, the workflow that tells a journey. The store is set before the shell mounts, so the shell starts on it.
    const { useDemoStore } = await import("@/store/demoStore");
    const { getWorkflowActor } = await import("@/engine/actorSingleton");
    useDemoStore.setState({ flowType: "Fax_QS_PA_Approved" } as any);
    await mountShell("full");
    getWorkflowActor().send({ type: "REFERRAL_RECEIVED" } as any);
    // The full view has the CRM and the other apps to show the work, so it has no panel.
    expect(screen.queryByRole("complementary", { name: "Behind the scenes" })).toBeNull();
    fireEvent.click(screen.getByRole("switch", { name: "Patient view" }));
    const panel = screen.getByRole("complementary", { name: "Behind the scenes" });
    expect(within(panel).getByRole("heading").textContent).toBe("Enrollment");
    fireEvent.click(screen.getByRole("switch", { name: "Patient view" }));
    expect(screen.queryByRole("complementary", { name: "Behind the scenes" })).toBeNull();
  });
});
