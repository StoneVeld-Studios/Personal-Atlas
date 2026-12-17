import type { PageIntent } from "./horizonModel";

import {
  evaluateSaveOutcome,
  type GuardianSaveOutcome,
} from "./guardianModel";

/** Read-only inspection does not require a pending save request. */
export type ProtectedIntent = Exclude<
  PageIntent,
  { kind: "notebook" }
>;

export type GuardianPhase =
  | "awaiting-decision"
  | "saving"
  | "confirmation-required"
  | "save-failed"
  | "authorized";

export interface GuardianRequest {
  readonly token: symbol;
  readonly intent: Readonly<ProtectedIntent>;
  readonly phase: GuardianPhase;
}

/**
 * Own one pending navigation request for an editor session.
 *
 * This controller stores no document content and performs no
 * database writes. Save acknowledgements must originate from
 * the existing editor save transaction.
 */
export class GuardianRequestController {
  private pending: GuardianRequest | null = null;
  private attempt: symbol | null = null;

  /** Return an immutable snapshot for the interface. */
  get current(): GuardianRequest | null {
    return this.pending;
  }

  /**
   * Retain the first request until explicitly resolved.
   * Never silently replace an existing destination.
   */
  request(intent: ProtectedIntent): GuardianRequest | null {
    if (this.pending !== null) {
      return null;
    }

    // Validate runtime input as well as TypeScript callers.
    if (!intent || typeof intent !== "object") {
      return null;
    }

    switch (intent.kind) {
      case "new":
        break;

      case "page":
      case "rename":
      case "organize":
        if (!Number.isSafeInteger(intent.id) || intent.id <= 0) {
          return null;
        }
        break;

      default:
        return null;
    }

    // Copy only supported navigation metadata.
    const destination: ProtectedIntent =
      intent.kind === "new"
        ? { kind: "new" }
        : { kind: intent.kind, id: intent.id };

    this.pending = Object.freeze({
      token: Symbol("guardian-request"),
      intent: Object.freeze(destination),
      phase: "awaiting-decision",
    });

    return this.pending;
  }

  /**
   * Begin a unique save attempt.
   * Confirmation requires an explicit second user action.
   */
  beginSave(
    requestToken: symbol,
    confirmed = false,
  ): symbol | null {
    const pending = this.pending;

    if (!pending || pending.token !== requestToken) {
      return null;
    }

    const permitted = confirmed
      ? pending.phase === "confirmation-required"
      : pending.phase === "awaiting-decision" ||
        pending.phase === "save-failed";

    if (!permitted || this.attempt !== null) {
      return null;
    }

    this.attempt = Symbol("guardian-save-attempt");
    this.transition("saving");

    return this.attempt;
  }

  /**
   * Accept only the acknowledgement belonging to the current
   * request and its active save attempt.
   */
  resolveSave(
    requestToken: symbol,
    attemptToken: symbol,
    outcome: GuardianSaveOutcome,
  ): boolean {
    if (
      !this.pending ||
      this.pending.token !== requestToken ||
      this.pending.phase !== "saving" ||
      this.attempt === null ||
      this.attempt !== attemptToken
    ) {
      return false;
    }

    // An attempt can be acknowledged only once.
    this.attempt = null;

    switch (evaluateSaveOutcome(outcome)) {
      case "continue":
        this.transition("authorized");
        break;

      case "await-confirmation":
        this.transition("confirmation-required");
        break;

      case "retain-draft":
        this.transition("save-failed");
        break;
    }

    return true;
  }

  /**
   * Consume a successful save authorization exactly once.
   * The editor must still validate its current state before
   * performing the actual navigation.
   */
  consume(requestToken: symbol): ProtectedIntent | null {
    if (
      !this.pending ||
      this.pending.token !== requestToken ||
      this.pending.phase !== "authorized"
    ) {
      return null;
    }

    const destination = { ...this.pending.intent };

    this.pending = null;
    this.attempt = null;

    return destination;
  }

  /**
   * Cancel navigation without touching the active document.
   * Cancellation is blocked while a save is in flight.
   */
  cancel(requestToken: symbol): boolean {
    if (
      !this.pending ||
      this.pending.token !== requestToken ||
      this.pending.phase === "saving"
    ) {
      return false;
    }

    this.pending = null;
    this.attempt = null;

    return true;
  }

  private transition(phase: GuardianPhase): void {
    if (this.pending) {
      this.pending = Object.freeze({
        ...this.pending,
        phase,
      });
    }
  }
}
