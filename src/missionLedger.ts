import { readWithDeadline } from "./documents.ts";

/** Only evidence codes cross the native command boundary. */
const reasons = {
  pending: ["reserved"],
  denied: ["invalid_request", "invalid_grant", "unsupported_operation", "no_grant", "scope_mismatch",
    "stale_grant", "revoked", "selection_changed", "ledger_inside_workspace"],
  cancelled: ["cancelled"],
  failed: ["inspection_failed", "host_failure", "worker_timeout", "worker_failed", "interrupted"],
  complete: ["inspection_complete"],
} as const;

export type Outcome = keyof typeof reasons;
export type Entry = {
  outcome: Outcome;
  reason: string;
  policyVersion: 1;
  platform: "linux" | "windows" | null;
};
export type Snapshot = { available: boolean; entries: Entry[]; hasMore: boolean };
export type LedgerView =
  | { kind: "browser" | "loading" | "unavailable" }
  | { kind: "snapshot"; snapshot: Snapshot };

export const outcomeLabels: Record<Outcome, string> = {
  pending: "Reserved", denied: "Denied", cancelled: "Cancelled", failed: "Failed", complete: "Complete",
};

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Rebuild the display object from approved fields; never retain extra data. */
export function parseLedger(value: unknown): Snapshot {
  if (!record(value) || typeof value.available !== "boolean" || typeof value.hasMore !== "boolean"
    || !Array.isArray(value.entries) || value.entries.length > 50
    || (!value.available && (value.entries.length !== 0 || value.hasMore))
    || (value.hasMore && value.entries.length !== 50)) throw new Error("Invalid ledger snapshot.");
  const entries = value.entries.map((entry: unknown): Entry => {
    if (!record(entry) || typeof entry.outcome !== "string" || !Object.hasOwn(reasons, entry.outcome)
      || typeof entry.reason !== "string" || entry.policyVersion !== 1
      || !(reasons[entry.outcome as Outcome] as readonly string[]).includes(entry.reason)
      || (entry.outcome === "complete" ? entry.platform !== "linux" && entry.platform !== "windows" : entry.platform !== null)) {
      throw new Error("Invalid ledger entry.");
    }
    return { outcome: entry.outcome as Outcome, reason: entry.reason, policyVersion: 1,
      platform: entry.platform as Entry["platform"] };
  });
  return { available: value.available, hasMore: value.hasMore, entries };
}

type Native = { core?: { invoke: (command: string) => Promise<unknown> } };

/** No arguments, write API, persistence, worker controls or raw native errors. */
export async function readMissionLedger(): Promise<LedgerView> {
  const native = (window as Window & { __TAURI__?: Native }).__TAURI__;
  if (!native?.core) return { kind: "browser" };
  try {
    return { kind: "snapshot", snapshot: parseLedger(await readWithDeadline(
      native.core.invoke("read_mission_ledger"), 3000)) };
  } catch {
    return { kind: "unavailable" };
  }
}
