import type { GuardianSaveOutcome } from "./guardianModel";

interface SaveSteps<T> {
  confirm: () => Promise<boolean>;
  checkpoint: () => Promise<void>;
  commit: () => Promise<T>;
  acknowledge: (result: T) => void;
  refresh: () => Promise<void>;
  onRefreshFailure: () => void;
  onAcknowledgementFailure: (error: unknown) => void;
}

/** Run one save under the caller's existing editor operation lock.
 * Storage errors propagate; a committed save is never retried as a failed write.
 */
export async function runGuardianSave<T>(
  steps: SaveSteps<T>,
): Promise<GuardianSaveOutcome> {
  if (!(await steps.confirm())) return "confirmation-required";
  await steps.checkpoint();
  const result = await steps.commit();
  try {
    steps.acknowledge(result);
  } catch (error) {
    // A reporting failure cannot reverse an acknowledged native commit.
    try { steps.onAcknowledgementFailure(error); } catch { /* Keep navigation blocked. */ }
    return "saved-editor-blocked";
  }
  try {
    await steps.refresh();
  } catch {
    try {
      steps.onRefreshFailure();
    } catch {
      // The commit succeeded, but the interface cannot report its state.
      return "saved-editor-blocked";
    }
  }
  return "saved";
}
