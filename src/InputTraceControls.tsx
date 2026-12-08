import { AtlasIcon } from "./AtlasIcon";
import { useEffect, useState } from "react";
import { clearInputTrace, inputTraceSnapshot, startInputTrace, stopInputTrace } from "./inputTrace";

/** Explicit reviewer control; the recording never resumes automatically. */
export default function InputTraceControls({ active }: { active: boolean }) {
  const [snapshot, setSnapshot] = useState(inputTraceSnapshot);
  const [notice, setNotice] = useState("");
  useEffect(() => { if (active) setSnapshot(inputTraceSnapshot()); }, [active]);
  function refresh() { setSnapshot(inputTraceSnapshot()); }
  return <section aria-label="Local input diagnostics">
    <h3>Input stability diagnostics</h3>
    <p className="muted">Optional review trace. Records only fixed event names and elapsed milliseconds, not writing, typed characters, page names or paths. Stays on this device; recording stops on restart. Starting a new trace replaces the previous one.</p>
    <p role="status">{snapshot.recording ? "Recording in this session" : "Recording off"} · {snapshot.entries.length} retained events</p>
    <div className="settings-reset-actions">
      <button type="button" disabled={snapshot.recording} onClick={() => {
        setNotice(startInputTrace() ? "Trace started. Reproduce only on saved disposable pages." : "Cannot start trace: local storage unavailable.");
        refresh();
      }}><AtlasIcon name="plus"/>Start new trace</button>
      <button type="button" disabled={!snapshot.recording} onClick={() => { stopInputTrace(); setNotice("Recording stopped."); refresh(); }}><AtlasIcon name="pause"/>Stop trace</button>
      <button type="button" onClick={refresh}><AtlasIcon name="refresh"/>Refresh trace</button>
      <button type="button" disabled={snapshot.recording} onClick={() => { setNotice(clearInputTrace() ? "Trace cleared." : "Trace could not be cleared."); refresh(); }}><AtlasIcon name="close"/>Clear trace</button>
    </div>
    {notice && <p role="status">{notice}</p>}
    {snapshot.failed && <p role="alert">Trace storage failed. Recent events may not survive a restart.</p>}
    {snapshot.entries.length > 0 && <><label htmlFor="input-trace-output">Retained trace (latest 256 events)</label>
      <textarea id="input-trace-output" readOnly rows={8} style={{ width: "100%" }}
        value={snapshot.entries.map(entry => `${entry.ms}ms ${entry.event}`).join("\n")}/></>}
    <p className="muted">A stall can prevent the last events from being stored. A missing event is diagnostic evidence, not proof of the cause.</p>
  </section>;
}
