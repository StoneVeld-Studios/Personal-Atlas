import { useState } from "react";
import PageEditor from "./PageEditor";

const sections = ["Horizon", "Page", "Connections", "Workshop", "Command Centre"] as const;
type Section = typeof sections[number];
const descriptions: Record<Section, string> = {
  Horizon: "Workspace overview and daily orientation.",
  Page: "Local Markdown documents.",
  Connections: "Relationships between documents. No indexing is active.",
  Workshop: "A place for trusted scripts and document tools. Integration is pending.",
  "Command Centre": "Jobs, Missions and Ledger. Execution is not exposed in this shell.",
};

export default function App() {
  const [entered, setEntered] = useState(false);
  const [section, setSection] = useState<Section>("Horizon");
  const [visitedPage, setVisitedPage] = useState(false);
  return <>
    <main className="gateway" hidden={entered}>
      <p className="eyebrow">PERSONAL ATLAS / MISSION 002</p>
      <h1>Gateway</h1>
      <p>Local-first workspace. Documents stay on this device.</p>
      <button onClick={() => setEntered(true)}>Enter workspace</button>
    </main>
  <div className="workspace" hidden={!entered}>
    <header><strong>Personal Atlas</strong><button onClick={() => setEntered(false)}>Gateway</button></header>
    <nav aria-label="Workspace sections">
      {sections.map((item) => <button key={item} aria-current={section === item ? "page" : undefined}
        onClick={() => { setSection(item); if (item === "Page") setVisitedPage(true); }}>{item}</button>)}
    </nav>
    <main className={section === "Page" ? "panel page-panel" : "panel"}>
      <div hidden={section === "Page"}>
      <p className="eyebrow">FOUNDATION / PREVIEW</p>
      <h1>{section}</h1><p>{descriptions[section]}</p>
      <p className="muted">This section is a preview. Document editing is available in Page; worker integration is pending.</p>
      </div>
      {visitedPage && <div className="page-editor-host" hidden={section !== "Page"}><PageEditor /></div>}
    </main>
  </div>
  </>;
}
