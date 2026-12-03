import { useEffect, useRef, useState } from "react";
import PageEditor from "./PageEditor";
import {
  allowedSection, availableSections, defaultPreferences, levelInfo, levels,
  parsePreferences, textSizes, type Preferences, type Section, type WorkspaceLevel,
} from "./workspace";

const PREF_KEY = "atlas.workspace.preferences.v1";
const descriptions: Record<Section, string> = {
  Horizon: "A place for your ideas, stories and plans.",
  Page: "Write and organise your pages.",
  Connections: "See how ideas relate to each other. This feature is not ready yet.",
  Workshop: "A place for trusted scripts and document tools. Integration is pending.",
  "Command Centre": "Jobs, Missions and Ledger. Execution is not exposed in this shell.",
};

function readPreferences(): Preferences {
  try { return parsePreferences(window.localStorage.getItem(PREF_KEY)); }
  catch { return { ...defaultPreferences }; }
}

export default function App() {
  const [preferences, setPreferences] = useState(readPreferences);
  const [entered, setEntered] = useState(false);
  const [section, setSection] = useState<Section>("Horizon");
  const [visitedPage, setVisitedPage] = useState(false);
  const gatewayHeading = useRef<HTMLHeadingElement>(null);
  const workspaceHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    document.documentElement.dataset.textSize = preferences.textSize;
    try { window.localStorage.setItem(PREF_KEY, JSON.stringify(preferences)); }
    catch { /* The current session remains usable if local preferences cannot persist. */ }
  }, [preferences]);

  function selectLevel(level: WorkspaceLevel) {
    setPreferences(previous => ({ ...previous, level }));
    setSection(previous => allowedSection(level, previous));
  }

  function navigate(next: Section) {
    setSection(allowedSection(preferences.level, next));
    if (next === "Page") setVisitedPage(true);
  }

  function changeView(next: boolean) {
    setEntered(next);
    // Move focus into the newly visible view after React updates the DOM.
    window.requestAnimationFrame(() => {
      if (!next) gatewayHeading.current?.focus();
      else if (section !== "Page") workspaceHeading.current?.focus();
      else document.getElementById("page-heading")?.focus();
    });
  }

  return <>
    <main className="gateway" hidden={entered}>
      <p className="eyebrow">PERSONAL ATLAS / MISSION 002</p>
      <h1 ref={gatewayHeading} tabIndex={-1}>Gateway</h1>
      <p>Make this workspace yours. Your pages stay on this device.</p>
      <fieldset className="workspace-choices">
        <legend>Choose your workspace</legend>
        {levels.map(level => <label key={level} className="workspace-choice">
          <input type="radio" name="workspace" value={level} checked={preferences.level === level}
            onChange={() => selectLevel(level)} />
          <span><strong>{level}</strong><small>{levelInfo[level]}</small></span>
        </label>)}
      </fieldset>
      <fieldset className="text-size-choices">
        <legend>Text size</legend>
        {textSizes.map(size => <label key={size} className="text-size-choice">
          <input type="radio" name="text-size" checked={preferences.textSize === size}
            onChange={() => setPreferences(previous => ({ ...previous, textSize: size }))} />
          <span>{size}%</span>
        </label>)}
      </fieldset>
      <p className="muted gateway-note">You can change these choices any time. Your saved pages stay the same.</p>
      <button className="primary-action" onClick={() => changeView(true)}>Enter workspace</button>
    </main>
    <div className="workspace" hidden={!entered}>
      <header>
        <strong>Personal Atlas</strong>
        <div className="workspace-header-actions">
          <span className="workspace-level">{preferences.level}</span>
          <button onClick={() => changeView(false)}>Gateway / Settings</button>
        </div>
      </header>
      <nav aria-label="Workspace sections">
        {availableSections(preferences.level).map(item => <button key={item}
          aria-current={section === item ? "page" : undefined} onClick={() => navigate(item)}>{item}</button>)}
      </nav>
      <main className={section === "Page" ? "panel page-panel" : "panel"}>
        <div hidden={section === "Page"}>
          <p className="eyebrow">{preferences.level === "Advanced" ? "FOUNDATION / PREVIEW" : "YOUR WORKSPACE"}</p>
          <h1 ref={workspaceHeading} tabIndex={-1}>{section}</h1>
          <p>{descriptions[section]}</p>
          {section === "Horizon" ? <div className="horizon-start">
            <h2>What would you like to do?</h2>
            <button className="primary-action" onClick={() => navigate("Page")}>Write or open a page</button>
            <p className="muted">Start with a title and a few words. You can save your page, read it again or make changes later.</p>
          </div> : <p className="muted">This section is a preview. Document editing is available in Page.</p>}
        </div>
        {visitedPage && <div className="page-editor-host" hidden={section !== "Page"}>
          <PageEditor level={preferences.level} />
        </div>}
      </main>
    </div>
  </>;
}
