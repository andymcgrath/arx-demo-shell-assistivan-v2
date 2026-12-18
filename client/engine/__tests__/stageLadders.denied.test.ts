import { describe, expect, it } from "vitest";
import { triggerRows } from "@/engine/workflow/triggers";
import { nextStep } from "@/shell/guidedNav";
import { jumpEvents } from "@/shell/stageJump";
import { defaultPayload } from "@/shell/triggerPayloads";
import { definitionFor } from "@/workflows/definitions";
import { stageMapFor } from "@/workflows/stageMaps";
import { SimulatedClock, ctx, runSteps, startFlow, withFrozenClock } from "./harness";

/**
 * The jump menu and the phase rail follow the `pa` fork. A DTP demo that picks a denied PA gets a ladder that denies the PA and
 * sends the cash offer, not one that approves it. Before, the ladder approved it whatever the pick, so Next did not know the agent's
 * PA row (which reveals the denial) was the step to press.
 */
const DENIED = { pa: "denied" };
const types = (stage: number, choices?: Record<string, string>) => jumpEvents("CoA_DTP", stage, choices).map((e) => e.type);

describe("the DTP ladder with a denied PA", () => {
  it("denies the PA at the Prior Authorization stage and approves nothing", () => {
    expect(types(4, DENIED)).toEqual(expect.arrayContaining(["COMPLETE_BI", "DENY_PA"]));
    expect(types(4, DENIED)).not.toContain("APPROVE_PA");
    expect(types(4, DENIED)).not.toContain("VERIFY_PA_APPROVED_SMS");
  });

  it("sends the cash offer, the payment and the delivery details at the Cash Offer stage", () => {
    const added = types(5, DENIED).slice(types(4, DENIED).length);
    expect(added).toEqual(["SEND_CASH_OFFER", "PATIENT_PAYS", "VERIFY_PAYMENT", "PATIENT_SETS_ADDRESS", "PATIENT_SELECTS_SHIP_DATE"]);
  });

  it("the approved path is unchanged", () => {
    expect(types(4, undefined)).toContain("APPROVE_PA");
    expect(types(4, { pa: "approved" })).toContain("APPROVE_PA");
  });

  it("lands on every stage with the machine taking each event, and delivers at the last", () => {
    withFrozenClock(() => {
      for (const stage of [2, 3, 4, 5, 6, 7, 8]) {
        const actor = startFlow("CoA_DTP", { choices: DENIED });
        const records = runSteps(actor, jumpEvents("CoA_DTP", stage, DENIED) as any);
        expect(records.filter((r: any) => r.ignored).map((r: any) => r.type), `stage ${stage}`).toEqual([]);
        const d = ctx(actor).workflowData;
        if (stage >= 4) expect(d.paStatus).toBe("denied");
        if (stage === 8) expect(d.pharmacyStatus).toBe("delivered");
        actor.stop();
      }
    });
  });

  it("Next presses the agent's PA row at the PA stage, and does not call it the patient's turn", () => {
    withFrozenClock(() => {
      const actor = startFlow("CoA_DTP", { clock: new SimulatedClock(), choices: DENIED });
      runSteps(actor, jumpEvents("CoA_DTP", 3, DENIED) as any);
      runSteps(actor, [{ type: "COMPLETE_BI", portal: "crm", result: "coverage_found" }] as any);
      const data = ctx(actor).workflowData;
      const step = nextStep("CoA_DTP", data, triggerRows(definitionFor("CoA_DTP")!, data, stageMapFor("CoA_DTP"), defaultPayload));
      expect(step).toMatchObject({ kind: "fire", row: { event: "VIEW_STAGE" } });
      actor.stop();
    });
  });
});
