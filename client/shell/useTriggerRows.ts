import { useEffect, useMemo, useRef, useState } from "react";
import { useSelector } from "@xstate/react";
import { useWorkflowActor } from "@/engine/WorkflowProvider";
import type { WorkflowData } from "@/engine/types";
import { eventFor, triggerRows, type TriggerRow } from "@/engine/workflow/triggers";
import { definitionFor } from "@/workflows/definitions";
import { stageMapFor } from "@/workflows/stageMaps";
import { useDemoStore } from "@/store/demoStore";
import type { SkipPlan } from "./guidedNav";
import { defaultPayload } from "./triggerPayloads";

/**
 * The Trigger rows for the running case, and the way to send one. The Trigger panel and the phase rail's Next button both
 * use it, so an agent step is held open the same way from either: sending VIEW_STAGE, keeping the stage open until the
 * result lands (as the CRM keeps its tab open), then sending LEAVE_STAGE. Leaving the view closes any stage still open.
 * Each send also tells the patient portal to follow (`forceNav`), since the patient did not cause it.
 */
export function useTriggerRows() {
  const actor = useWorkflowActor();
  const data = useSelector(actor, (s) => (s.context as { workflowData: WorkflowData }).workflowData);
  const forceNav = useDemoStore((s) => s.forceNav);
  const [lastFired, setLastFired] = useState("");
  /** Why the last Skip stopped, or empty. */
  const [skipNote, setSkipNote] = useState("");
  /** Stages this hook has open. */
  const viewing = useRef(new Set<string>());

  const rows = useMemo(() => {
    const def = definitionFor(data.flowType);
    return def ? triggerRows(def, data, stageMapFor(data.flowType), defaultPayload) : [];
  }, [data]);

  // Close a stage when its result has landed (the agent row is gone).
  useEffect(() => {
    for (const stage of [...viewing.current]) {
      if (!rows.some((r) => r.kind === "agent" && r.stage === stage)) {
        viewing.current.delete(stage);
        actor.send({ type: "LEAVE_STAGE", portal: "crm", stage } as any);
        // The result the agent step revealed came from the shell, not the phone, so the phone follows it.
        forceNav();
        setLastFired("");
      }
    }
  }, [rows, actor, forceNav]);
  // Close every open stage when the view goes away, as closing the tab does.
  useEffect(
    () => () => {
      for (const stage of viewing.current) actor.send({ type: "LEAVE_STAGE", portal: "crm", stage } as any);
      viewing.current.clear();
    },
    [actor],
  );

  /** Sends a row. `chosen` overrides the default payload (a picked pharmacy, a date). */
  const fire = (row: TriggerRow, chosen: Record<string, unknown> = {}) => {
    setSkipNote("");
    const payload = { ...row.payload, ...defaultPayload(row.event, data), ...chosen };
    if (row.kind === "agent" && row.stage) viewing.current.add(row.stage);
    actor.send(eventFor({ ...row, payload }) as any);
    // Sent from the shell, not the phone: the phone moves to the screen for the new state.
    forceNav();
    const wait = row.reveals?.afterMs ? `${Math.round(row.reveals.afterMs / 100) / 10}s` : "now";
    setLastFired(row.kind === "agent" ? `${row.label}: waiting ${wait}` : `Sent ${row.label}`);
  };

  /**
   * Skip: sends the events the patient would have sent, in order, as real machine events. An event the machine would not take
   * stops it there: the case stays where it is and `skipNote` says which one was refused. Nothing is forced.
   */
  const skip = (plan: SkipPlan) => {
    let sent = 0;
    setSkipNote("");
    for (const e of plan.events) {
      if (!actor.getSnapshot().can(e as any)) {
        setSkipNote(`Skip stopped: the workflow refused ${e.type}, so the case stays where it is.`);
        break;
      }
      actor.send(e as any);
      sent++;
    }
    // Sent from the shell, not the phone: the phone moves to the screen for the new state.
    if (sent) forceNav();
    setLastFired(sent ? `Skipped ${sent} patient ${sent === 1 ? "step" : "steps"}` : "");
  };

  return { data, rows, fire, skip, skipNote, lastFired };
}
