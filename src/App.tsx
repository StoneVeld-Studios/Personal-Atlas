import { useEffect, useRef, useState } from "react";
import PageEditor from "./PageEditor";
import Horizon from "./Horizon";
import Discovery from "./Discovery";
import Connections from "./Connections";
import type { PageIntent } from "./horizonModel";
import {
  allowedSection, availableSections, defaultPreferences, levelInfo, levels,
  parsePreferences, textSizes, type Preferences, type Section, type WorkspaceLevel,
} from "./workspace";

const PREF_KEY = "atlas.workspace.preferences.v1";
const descriptions: Record<Section, string> = {
  Horizon: "A place for your ideas, stories and plans.",
  Page: "Write and organise your pages.",
  Connections: "See how ideas relate to each other.",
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
  const [pageIntent, setPageIntent] = useState<PageIntent | null>(null);
  const [discoveryOpen, setDiscoveryOpen] = useState(false);
  const discoveryButton = useRef<HTMLButtonElement>(null);
  const discoveryHost = useRef<HTMLDivElement>(null);
  function closeDiscovery() {
    setDiscoveryOpen(false);
    discoveryButton.current?.focus();
  }
  useEffect(() => {
    if (!entered) return;
    const keyboard = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "p") {
        event.preventDefault();
        setDiscoveryOpen(value => !value);
      }
    };
    document.addEventListener("keydown", keyboard);
    return () => document.removeEventListener("keydown", keyboard);
  }, [entered]);
  useEffect(() => {
    if (!discoveryOpen) return;
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !discoveryHost.current?.contains(event.target)) setDiscoveryOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [discoveryOpen]);
  function toggleFavourite(id: number) {
    setPreferences(previous => ({
      ...previous, favourites: previous.favourites.includes(id)
        ? previous.favourites.filter(value => value !== id) : [...previous.favourites, id],
    }));
  }
  const gatewayHeading = useRef<HTMLHeadingElement>(null);
  const workspaceHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    document.documentElement.dataset.textSize = preferences.textSize;
    document.documentElement.dataset.textTone = preferences.textTone;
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
    else setPageIntent(null);
  }

  function openFromHorizon(intent: PageIntent) {
    setPageIntent(intent);
    navigate("Page");
  }

  function changeView(next: boolean) {
    setDiscoveryOpen(false);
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
      <div className="gateway-nickname"><label htmlFor="nickname">Universe nickname (optional)</label>
        <input id="nickname" value={preferences.nickname} maxLength={48} placeholder="Your nickname" onChange={event => setPreferences(previous => ({ ...previous, nickname: event.target.value }))} />
      </div>
      <fieldset className="workspace-choices">
        <legend>Choose your workspace</legend>
        {levels.map(level => <label key={level} className="workspace-choice">
          <input type="radio" name="workspace" value={level} checked={preferences.level === level}
            onChange={() => selectLevel(level)} />
          <span><strong>{level}</strong><small>{levelInfo[level]}</small></span>
        </label>)}
      </fieldset>
      <fieldset className="text-size-choices">
        <legend>Workspace text size</legend>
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
          <div className="discovery-host" ref={discoveryHost}>
            <button type="button" ref={discoveryButton} aria-expanded={discoveryOpen} title="Find pages (Ctrl+P)" onClick={() => setDiscoveryOpen(value => !value)}>⌕ Find</button>
            {discoveryOpen && <Discovery favourites={preferences.favourites} onClose={closeDiscovery}
              onOpen={id => { setDiscoveryOpen(false); openFromHorizon({ kind: "page", id }); }}
              onNew={() => { setDiscoveryOpen(false); openFromHorizon({ kind: "new" }); }} />}
          </div>
          <span className="workspace-level">{preferences.level}</span>
          <button onClick={() => changeView(false)}>Gateway / Settings</button>
        </div>
      </header>
      <nav aria-label="Workspace sections">
        {availableSections(preferences.level).map(item => <button key={item}
          aria-current={section === item ? "page" : undefined} onClick={() => navigate(item)}>{item}</button>)}
      </nav>
      <main className={section === "Page" ? "panel page-panel" : section === "Horizon" ? "panel horizon-panel" : "panel"}>
        {entered && section === "Horizon" && <Horizon nickname={preferences.nickname} favourites={preferences.favourites} headingRef={workspaceHeading}
          onWrite={() => navigate("Page")} onNavigate={openFromHorizon} />}
        {entered && section === "Connections" && <Connections headingRef={workspaceHeading} onOpen={id => openFromHorizon({ kind: "page", id })} />}
        {section !== "Page" && section !== "Horizon" && section !== "Connections" && <div>
          <p className="eyebrow">{preferences.level === "Advanced" ? "FOUNDATION / PREVIEW" : "YOUR WORKSPACE"}</p>
          <h1 ref={workspaceHeading} tabIndex={-1}>{section}</h1>
          <p>{descriptions[section]}</p>
          <p className="muted">This section is a preview. Document editing is available in Page.</p>
        </div>}
        {visitedPage && <div className="page-editor-host" hidden={section !== "Page"}>
          <PageEditor preferences={preferences} onPreferences={patch => setPreferences(previous => ({ ...previous, ...patch }))} favourites={preferences.favourites} onToggleFavourite={toggleFavourite} level={preferences.level} intent={pageIntent} onIntentConsumed={() => setPageIntent(null)} />
        </div>}
      </main>
    </div>
  </>;
}
