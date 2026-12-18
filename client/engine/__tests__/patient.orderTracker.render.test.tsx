// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import { PortalRouter } from "@/lib/portalRouter";
import { switchWorkflow, useActorStore } from "@/engine/actorSingleton";
import { WorkflowProvider } from "@/engine/WorkflowProvider";
import { useDemoStore } from "@/store/demoStore";
import OrderTracker from "@/portals/patient/pages/OrderTracker";
import { jumpEvents } from "@/shell/stageJump";
import { ctx, startFlow } from "./harness";

vi.hoisted(() => {
  vi.useFakeTimers({ now: new Date("2026-01-15T12:00:00.000Z"), toFake: ["Date"] });
});

/**
 * The order tracker returns the retail tracker early for a Copay case that picked retail or mail order. Its hooks must all run
 * before that return, or a Reset (or a demo switch) that flips the case back crashes the page with "Rendered more hooks than
 * during the previous render".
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

describe("order tracker hook order", () => {
  it("survives a Reset that takes a Copay case off the retail tracker", () => {
    const actor = startFlow("CoA_Copay");
    for (const e of jumpEvents("CoA_Copay", 6, undefined)) actor.send(e as any);
    expect(["retail", "mail_order"]).toContain(ctx(actor).workflowData.pricingOption);
    useDemoStore.setState({ flowType: "CoA_Copay" } as any);
    switchWorkflow("CoA_Copay");
    useActorStore.getState().setActor(actor as any);
    render(
      <WorkflowProvider>
        <PortalRouter>
          <OrderTracker />
        </PortalRouter>
      </WorkflowProvider>,
    );
    expect(() => act(() => void actor.send({ type: "RESET" } as any))).not.toThrow();
    actor.stop();
  });
});
