import { useId } from "react";
import { AtlasIcon } from "./AtlasIcon";
import type { GuardianPhase } from "./guardianRequest";

interface Props {
  currentTitle: string;
  destinationTitle: string;
  destinationAction: string;
  phase: GuardianPhase;
  dirty: boolean;
  recovery: "idle" | "pending" | "saved" | "failed";
  busy: boolean;
  canSave: boolean;
  onSave: () => void;
  onCancel: () => void;
  onReturnToDiscovery?: () => void;
}

/** Presentation only: the editor retains all storage and navigation authority. */
export default function GuardianPanel({
  currentTitle, destinationTitle, destinationAction, phase, dirty, recovery,
  busy, canSave, onSave, onCancel, onReturnToDiscovery,
}: Props) {
  const heading = useId();
  const saving = busy || phase === "saving" || phase === "authorized";
  const confirmation = phase === "confirmation-required";
  const recoveryLabel = !dirty ? "No unsaved changes" : recovery === "saved"
    ? "Draft recovery confirmed" : recovery === "failed" ? "Recovery not confirmed"
    : recovery === "pending" ? "Securing draft…" : "Unsaved changes";
  const message = phase === "save-failed" ? "Save or continuation was blocked. Your current page remains open."
    : confirmation ? "Confirm the duplicate title below, or keep working."
    : phase === "authorized" ? "Save acknowledged. Checking the editor before opening the destination."
    : saving ? "Working with local storage. Your destination is retained."
    : !dirty ? "Your page has no unsaved changes. Cancel this request and choose the destination again."
    : "Save your current page before opening the requested destination.";
  return <section className="guardian-panel" aria-labelledby={heading} data-phase={phase}
    onKeyDown={event => {
      if (event.key === "Escape" && !saving) {
        event.preventDefault(); event.stopPropagation(); onCancel();
      }
    }}>
    <div className="guardian-heading">
      <AtlasIcon name="shield"/>
      <div><h2 id={heading}>Guardian</h2><span>Protecting your work</span></div>
    </div>
    <div className="guardian-route">
      <div className="guardian-page">
        <small>Current document</small>
        <strong>{currentTitle.trim() || "Untitled page"}</strong>
        <span className="guardian-recovery" data-recovery={recovery}>{recoveryLabel}</span>
      </div>
      <div className="guardian-route-arrow"><AtlasIcon name="right"/></div>
      <div className="guardian-page">
        <small>{destinationAction}</small>
        <strong>{destinationTitle}</strong>
        <span>Navigation request retained</span>
      </div>
    </div>
    <p className="guardian-message" role="status">{message}</p>
    <div className="guardian-actions">
      <button type="button" className="primary-action" disabled={!canSave || saving || confirmation} onClick={onSave}>
        <AtlasIcon name="save"/>{phase === "save-failed" ? "Retry save and continue" : "Save and continue"}
      </button>
      <button type="button" disabled={saving} onClick={onCancel}><AtlasIcon name="write"/>Keep working</button>
      {onReturnToDiscovery && <button type="button" disabled={saving} onClick={onReturnToDiscovery}><AtlasIcon name="search"/>Return to Discovery</button>}
    </div>
  </section>;
}
