import { useState } from "react";

const sections = ["Horizon", "Page", "Connections", "Workshop", "Command Centre"] as const;
type Section = typeof sections[number];
const descriptions: Record<Section, string> = {
  Horizon: "Workspace overview and daily orientation.",
  Page: "Markdown authoring and document recovery. Editor integration is pending.",
  Connections: "Relationships between documents. No indexing is active.",
  Workshop: "A place for trusted scripts and document tools. Integration is pending.",
  "Command Centre": "Jobs, Missions and Ledger. Execution is not exposed in this shell.",
};

export default function App() {
  const [entered, setEntered] = useState(false);
  const [section, setSection] = useState<Section>("Horizon");
  if (!entered) {
    return <main className="gateway">
      <p className="eyebrow">PERSONAL ATLAS / MISSION 002</p>
      <h1>Gateway</h1>
      <p>Local-first workspace foundation. No personal data is loaded.</p>
      <button onClick={() => setEntered(true)}>Enter workspace</button>
    </main>;
  }
  return <div className="workspace">
    <header><strong>Personal Atlas</strong><button onClick={() => setEntered(false)}>Gateway</button></header>
    <nav aria-label="Workspace sections">
      {sections.map((item) => <button key={item} aria-current={section === item ? "page" : undefined}
        onClick={() => setSection(item)}>{item}</button>)}
    </nav>
    <main className="panel">
      <p className="eyebrow">FOUNDATION / PREVIEW</p>
      <h1>{section}</h1><p>{descriptions[section]}</p>
      <p className="muted">Navigation only. Storage, editor, and native worker integration are not enabled.</p>
    </main>
  </div>;
}
