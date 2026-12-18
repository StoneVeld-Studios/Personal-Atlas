import type { AtlasDocument } from "./documents";

/** A durable save receipt is scoped to the exact editor snapshot. */
export interface NavigationReceipt {
  readonly token: symbol;
  readonly id: number;
  readonly revision: number;
  readonly title: string;
  readonly body: string;
}

export interface NavigationState {
  readonly token: symbol;
  readonly active: boolean;
  readonly ready: boolean;
  readonly busy: boolean;
  readonly locked: boolean;
  readonly composing: boolean;
  readonly dirty: boolean;
  readonly inputSettled: boolean;
  readonly saved: AtlasDocument | null;
  readonly title: string;
  readonly body: string;
}

export function mayContinue(
  receipt: NavigationReceipt,
  state: NavigationState,
): boolean {
  return receipt.token === state.token &&
    state.active && state.ready && !state.busy && !state.locked &&
    !state.composing && !state.dirty && state.inputSettled &&
    Number.isSafeInteger(receipt.id) && receipt.id > 0 &&
    Number.isSafeInteger(receipt.revision) && receipt.revision > 0 &&
    state.saved?.id === receipt.id &&
    state.saved.revision === receipt.revision &&
    state.saved.title === receipt.title &&
    state.saved.body === receipt.body &&
    state.title === receipt.title &&
    state.body === receipt.body;
}
