import { describe, it, expect } from "vitest";
import { menuPaths, routedPaths } from "@/engine/workflow/screens";
import { screenMapFor } from "@/workflows/screenMaps";
import type { FlowType } from "@/engine/types";
import { runSteps, startFlow, withFrozenClock } from "./harness";
import { SCENARIOS } from "./scenarios";

/**
 * The first enrollment code goes to the number on file, so there is no phone-number screen. The text-message tap is the
 * VERIFY_SMS event, and the screen after it is the code screen.
 */

const FLOWS = [...new Set(SCENARIOS.map((s) => s.flowType))] as FlowType[];

describe("no phone-number step", () => {
  it.each(FLOWS)("%s lists no /phone-verification screen, in the menu or in a rule", (flowType) => {
    const map = screenMapFor(flowType);
    if (!map) return;
    expect(menuPaths(map, flowType)).not.toContain("/phone-verification");
    expect(routedPaths(map, flowType)).not.toContain("/phone-verification");
    expect(map.screens.map((s) => s.path)).not.toContain("/phone-verification");
  });

  const withTap = SCENARIOS.filter((s) => s.steps.some((st) => st.type === "VERIFY_SMS"));

  it.each(withTap.map((s) => [s.name, s] as const))("%s: from the text-message tap, the next screen is the code screen", (_name, scenario) => {
    withFrozenClock(() => {
      const actor = startFlow(scenario.flowType, { choices: scenario.choices });
      const at = scenario.steps.findIndex((st) => st.type === "VERIFY_SMS");
      const before = runSteps(actor, scenario.steps.slice(0, at));
      const [tap] = runSteps(actor, [scenario.steps[at]]);
      actor.stop();
      // A scenario whose enrollment is already done (an HCP enrolled the patient) ignores the tap. Its own end-state test covers it.
      if (!tap.accepted) return;
      expect(tap.route).not.toBe("/phone-verification");
      // PrES sends the whole enrollment in one tap from the attestation page, with no text-message screen. It has no code screen to land on.
      if (before[before.length - 1]?.route !== "/sms-message") return;
      expect(tap.route).toBe("/otp-verification");
    });
  });

  it("covers the scenarios that show the text-message screen", () => {
    expect(withTap.length).toBeGreaterThan(10);
  });
});
