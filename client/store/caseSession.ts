/**
 * The session keys that belong to the running case (the patient's identity, the workflow snapshot, the PrES application). A
 * Reset All and a stage jump both clear them, through this one function, so they cannot drift. It leaves `arx-demo-shell`
 * (resetDemo() already wrote the right flow there; wiping it lets a reload revert the workflow) and `arx-demo-session`
 * (removing it makes the next load look like a new session and reset the selected scenario).
 */
const CASE_KEYS = ["arx-patient-identity", "arxWorkflow_v2", "arx-prespap-application"] as const;

export function clearCaseSession(): void {
  for (const key of CASE_KEYS) sessionStorage.removeItem(key);
}
