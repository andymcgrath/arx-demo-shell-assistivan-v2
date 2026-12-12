import { Pill } from "lucide-react";
import { useNavigate } from "@/lib/portalRouter";
import { usePersonaState, useWorkflowDispatch } from "@/engine/WorkflowProvider";
import { screenMapFor } from "@/workflows/screenMaps";
import { nextPath } from "@/engine/workflow/screens";
import ListEntryScreen from "@/portals/patient/components/enrollment/ListEntryScreen";

/** Triage intake, question 1 of 3 (Standard). The next screen comes from the workflow's screen catalog. */
export default function AdditionalMedications() {
  const navigate = useNavigate();
  const dispatch = useWorkflowDispatch();
  const { workflowData } = usePersonaState("patient");

  return (
    <ListEntryScreen
      icon={<Pill className="w-6 h-6" />}
      title="Are you taking any other medications?"
      subtitle="Include prescriptions, over-the-counter drugs, vitamins, and supplements. Your pharmacy uses this to check for interactions."
      inputLabel="Medication name"
      addLabel="Add medication"
      suggestions={["Blood pressure medicine", "Cholesterol medicine", "Diabetes medicine", "Pain reliever", "Vitamin D"]}
      emptyContinueLabel="I don't take any others"
      onSubmit={(medications) => {
        dispatch("SUBMIT_ADDITIONAL_MEDICATIONS", { portal: "patient", medications });
        const map = screenMapFor(workflowData.flowType);
        const next = map && nextPath(map, workflowData.flowType, "/additional-medications");
        if (next) navigate(next);
      }}
    />
  );
}
