import { ShieldAlert } from "lucide-react";
import { useNavigate } from "@/lib/portalRouter";
import { usePersonaState, useWorkflowDispatch } from "@/engine/WorkflowProvider";
import { screenMapFor } from "@/workflows/screenMaps";
import { nextPath } from "@/engine/workflow/screens";
import ListEntryScreen from "@/portals/patient/components/enrollment/ListEntryScreen";

/** Triage intake, question 2 of 3 (Standard). */
export default function Allergies() {
  const navigate = useNavigate();
  const dispatch = useWorkflowDispatch();
  const { workflowData } = usePersonaState("patient");

  return (
    <ListEntryScreen
      icon={<ShieldAlert className="w-6 h-6" />}
      title="Do you have any allergies?"
      subtitle="Tell us about any drug, food, or latex allergies so your pharmacy can keep your treatment safe."
      inputLabel="Allergy (e.g. Penicillin)"
      addLabel="Add allergy"
      suggestions={["Penicillin", "Sulfa drugs", "Latex", "Aspirin", "Shellfish"]}
      emptyContinueLabel="I have no known allergies"
      onSubmit={(allergies) => {
        dispatch("SUBMIT_ALLERGIES", { portal: "patient", allergies });
        const map = screenMapFor(workflowData.flowType);
        const next = map && nextPath(map, workflowData.flowType, "/allergies");
        if (next) navigate(next);
      }}
    />
  );
}
