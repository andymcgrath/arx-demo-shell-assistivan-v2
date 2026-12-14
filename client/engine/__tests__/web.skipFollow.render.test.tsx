// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { act, cleanup, render, screen } from "@testing-library/react";
import { switchWorkflow, useActorStore } from "@/engine/actorSingleton";
import { WorkflowProvider } from "@/engine/WorkflowProvider";
import { useDemoStore } from "@/store/demoStore";
import WebPortal from "@/portals/web/index";
import HcpSite from "@/portals/web/hcp/HcpSite";
import PesSite from "@/portals/web/pes/PesSite";
import { startFlow } from "./harness";

// The test brand has no HCP site content. The template brand's stands in, so the page can draw.
vi.mock("@/portals/web/hcp/content", async (orig) => {
  const real = await orig<typeof import("@/portals/web/hcp/content")>();
  const fs = await import("node:fs");
  const template = JSON.parse(fs.readFileSync("brands/_template/brand.json", "utf8"));
  return { ...real, hcpSite: () => template.hcpSite };
});

vi.hoisted(() => {
  vi.useFakeTimers({ now: new Date("2026-01-15T12:00:00.000Z"), toFake: ["Date"] });
});

/**
 * The web enrollment pages keep their step in local state. A submit the shell sends for the patient (the presenter's Skip) must
 * move the page on, as the patient's own submit does. Before, the page stayed on its first screen while the case had moved on.
 */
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

function mount(flow: "CoA_Web_Copay" | "CoA_Web_HCP_Patient" | "CoA_HCP_Enroll", ui: JSX.Element, choices?: Record<string, string>) {
  const actor = startFlow(flow, choices ? { choices } : {});
  useDemoStore.setState({ flowType: flow } as any);
  switchWorkflow(flow);
  useActorStore.getState().setActor(actor as any);
  render(<MemoryRouter><WorkflowProvider>{ui}</WorkflowProvider></MemoryRouter>);
  return actor;
}

describe("a submit the shell sends moves the web page on", () => {
  it("the consumer web page leaves its intro for the results when WEB_SUBMIT arrives from outside", () => {
    const actor = mount("CoA_Web_Copay", <WebPortal />);
    expect(screen.getByRole("button", { name: /get started|start/i })).toBeTruthy();
    act(() => void actor.send({ type: "WEB_SUBMIT", portal: "patient" } as any));
    expect(screen.queryByRole("button", { name: /get started|start/i })).toBeNull();
    actor.stop();
  });

  it("the PES site moves from its welcome page to the confirmation when PES_SUBMIT arrives from outside", () => {
    const actor = mount("CoA_Web_HCP_Patient", <PesSite />, { audience: "patient", bi: "no_coverage_pap" });
    expect(screen.queryByText("Enrollment submitted")).toBeNull();
    act(() => void actor.send({ type: "HCP_REFERRAL_SUBMIT", portal: "provider" } as any));
    act(() => void actor.send({ type: "PES_SUBMIT", portal: "patient" } as any));
    expect(screen.getByText("Enrollment submitted")).toBeTruthy();
    actor.stop();
  });

  it("the HCP site moves from the product page to the confirmation when the enrollment arrives from outside", () => {
    const actor = mount("CoA_HCP_Enroll", <HcpSite />);
    expect(screen.queryByText("Enrollment submitted")).toBeNull();
    act(() => void actor.send({ type: "HCP_ENROLL_SUBMIT", portal: "provider" } as any));
    expect(screen.getByText("Enrollment submitted")).toBeTruthy();
    actor.stop();
  });
});
