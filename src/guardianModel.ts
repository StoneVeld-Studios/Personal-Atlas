import {
  decidePageIntent,
  type PageIntent,
} from "./horizonModel";

export interface GuardianContext {
  readonly ready: boolean;
  readonly busy: boolean;
  readonly dirty: boolean;
}

export type GuardianDecision =
  | "allow"
  | "inspect"
  | "prompt"
  | "wait";

export type GuardianSaveOutcome =
  | "saved"
  | "saved-editor-blocked"
  | "confirmation-required"
  | "failed"
  | "blocked";

export type GuardianContinuation =
  | "continue"
  | "await-confirmation"
  | "retain-draft";

/**
 * Coordinate navigation using the existing protection model.
 * Never authorize navigation while the editor is unavailable
 * or another operation is in progress.
 */
export function evaluateNavigation(
  intent: PageIntent,
  context: GuardianContext,
): GuardianDecision {
  if (!context.ready || context.busy) {
    return "wait";
  }

  const decision = decidePageIntent(intent, context.dirty);

  switch (decision) {
    case "inspect":
      return "inspect";

    case "protect":
      return "prompt";

    case "open":
      return "allow";

    default:
      // Unexpected decisions must fail closed.
      return "wait";
  }
}

/**
 * Continue only after an explicitly confirmed durable save.
 * A recovery checkpoint is not a completed document save.
 */
export function evaluateSaveOutcome(
  outcome: GuardianSaveOutcome,
): GuardianContinuation {
  switch (outcome) {
    case "saved":
      return "continue";

    case "confirmation-required":
      return "await-confirmation";

    case "saved-editor-blocked":
    case "failed":
    case "blocked":
    default:
      return "retain-draft";
  }
}
