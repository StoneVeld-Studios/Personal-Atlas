import { AtlasIcon } from "./AtlasIcon";
import { useEffect, useState, type Ref } from "react";
import { outcomeLabels, readMissionLedger, type LedgerView } from "./missionLedger";

export default function CommandCentre({ headingRef }: { headingRef: Ref<HTMLHeadingElement> }) {
  const [view, setView] = useState<LedgerView>({ kind: "loading" });
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let active = true;
    void readMissionLedger().then(result => { if (active) setView(result); });
    return () => { active = false; };
  }, [refresh]);

  return <CommandCentreView headingRef={headingRef} view={view} onRefresh={() => {
    setView({ kind: "loading" });
    setRefresh(value => value + 1);
  }} />;
}

/** Pure presentation, also used by the startup rendering tests. */
export function CommandCentreView({ headingRef, view, onRefresh }: {
  headingRef?: Ref<HTMLHeadingElement>; view: LedgerView; onRefresh: () => void;
}) {
  const snapshot = view.kind === "snapshot" ? view.snapshot : null;
  const status = view.kind === "loading" ? "Reading local ledger…"
    : view.kind === "browser" ? "Open the native desktop application to read local evidence."
    : view.kind === "unavailable" ? "Ledger unavailable. No changes were made. Try Refresh."
    : !snapshot?.available ? "No host ledger has been created in this application yet."
    : snapshot.entries.length === 0 ? "The ledger exists but has no recorded missions."
    : `${snapshot.entries.length} recent reservations${snapshot.hasMore ? " (more retained locally)" : ""}.`;

  return <div className="command-centre">
    <p className="eyebrow">COMMAND CENTRE / FOUNDATION</p>
    <h1 ref={headingRef} tabIndex={-1}>Command Centre</h1>
    <p className="muted">Inspect mission evidence without granting execution authority.</p>
    <div className="mission-boundary" aria-label="Execution boundary">
      <div><span className="mission-kicker">EXECUTION</span><strong className="mission-locked">Disabled</strong></div>
      <div><span className="mission-kicker">ACCESS</span><strong>Read only</strong></div>
      <div><span className="mission-kicker">SCOPE</span><strong>Diagnostic evidence</strong></div>
    </div>
    <section className="mission-ledger" aria-labelledby="mission-ledger-heading" aria-busy={view.kind === "loading"}>
      <div className="mission-ledger-heading">
        <div><p className="eyebrow">LOCAL / RECEIPTS</p><h2 id="mission-ledger-heading">Mission Ledger</h2></div>
        <button type="button" disabled={view.kind === "loading"} onClick={onRefresh}><AtlasIcon name="refresh"/>Refresh</button>
      </div>
      <p role="status" className={view.kind === "unavailable" ? "editor-error" : "muted"}>{status}</p>
      {snapshot?.available && snapshot.entries.length > 0 && <>
        <div className="mission-table-scroll">
          <table className="mission-table">
            <caption>Newest reservations first · maximum 50</caption>
            <thead><tr><th scope="col">Outcome</th><th scope="col">Reason</th><th scope="col">Policy</th><th scope="col">Platform</th></tr></thead>
            <tbody>{snapshot.entries.map((entry, index) => <tr key={index}>
              <td><span className={"mission-outcome mission-" + entry.outcome}>{outcomeLabels[entry.outcome]}</span></td>
              <td>{entry.reason.replaceAll("_", " ")}</td>
              <td>v{entry.policyVersion}</td>
              <td>{entry.platform === "linux" ? "Linux" : entry.platform === "windows" ? "Windows" : "—"}</td>
            </tr>)}</tbody>
          </table>
        </div>
        <p className="muted">Reserved does not mean running. Receipt order is not completion time.</p>
      </>}
      <p className="mission-privacy muted">No document content, paths, identifiers or session keys are exposed here. This view cannot start, retry, cancel or recover a mission.</p>
    </section>
  </div>;
}
