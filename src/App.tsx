import { stopInputTrace } from "./inputTrace";
import { AtlasIcon, sectionIcons } from "./AtlasIcon";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { documents, errorMessage } from "./documents";
import { completeSafeClose, type CloseCheckpoint } from "./safeClose";
import Settings from "./Settings";
import PageEditor from "./PageEditor";
import Horizon from "./Horizon";
import Discovery from "./Discovery";
import Connections from "./Connections";
import CommandCentre from "./CommandCentre";
import Workshop from "./Workshop";
import type { PageIntent } from "./horizonModel";
import {
  allowedSection, availableSections, defaultPreferences, resetPreferences,
  parsePreferences, type Preferences, type Section,
} from "./workspace";

const PREF_KEY = "atlas.workspace.preferences.v1";
function readPreferences(): Preferences {
  try { return parsePreferences(window.localStorage.getItem(PREF_KEY)); }
  catch { return { ...defaultPreferences }; }
}

export default function App() {
  const [preferences, setPreferences] = useState(readPreferences);
  const [entered, setEntered] = useState(false);
  const [everEntered, setEverEntered] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [section, setSection] = useState<Section>("Horizon");
  const [universeOpen, setUniverseOpen] = useState(false);
  const [universeVisit, setUniverseVisit] = useState(0);
  // Only entering the sky advances its visual phase; refreshing metadata does not.
  useEffect(() => {
    if (entered && section === "Horizon" && universeOpen) setUniverseVisit(value => value + 1);
  }, [entered, section, universeOpen]);
  const [tabHost, setTabHost] = useState<HTMLDivElement | null>(null);
  const [visitedPage, setVisitedPage] = useState(false);
  const closeCheckpoint = useRef<CloseCheckpoint | null>(null);
  const closing = useRef(false);
  const [closePending,setClosePending] = useState(false);
  const [closeError,setCloseError] = useState("");
  useLayoutEffect(() => {
    const onClose = () => {
      if (closing.current) return;
      closing.current=true;
      flushSync(() => { setClosePending(true); setCloseError(""); });
      void completeSafeClose(visitedPage,closeCheckpoint.current,documents.recovery,documents.finishClose).catch(error => {
        closing.current=false;
        setClosePending(false);
        setCloseError("Window kept open: " + errorMessage(error));
      });
    };
    window.addEventListener("atlas:close-requested",onClose);
    return () => window.removeEventListener("atlas:close-requested",onClose);
  },[visitedPage]);
  const [resumeOnMount, setResumeOnMount] = useState(false);
  const [preferenceWarning, setPreferenceWarning] = useState("");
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
        setFocusMode(false);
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
    document.documentElement.dataset.theme = preferences.theme;
    document.documentElement.dataset.writingFont = preferences.writingFont;
    document.documentElement.dataset.lineSpacing = preferences.lineSpacing;
    document.documentElement.dataset.pageWidth = preferences.pageWidth;
    document.documentElement.dataset.reducedMotion = String(preferences.reducedMotion);
    document.documentElement.dataset.largeControls = String(preferences.largeControls);
    try { window.localStorage.setItem(PREF_KEY, JSON.stringify(preferences)); setPreferenceWarning(""); }
    catch { setPreferenceWarning("Workspace preferences could not be saved. Current settings still work for this session."); }
  }, [preferences]);

  useEffect(() => { if (preferences.level !== "Advanced") stopInputTrace(); }, [preferences.level]);

  function patchPreferences(patch: Partial<Preferences>) {
    setPreferences(previous => ({ ...previous, ...patch }));
    if (patch.level) setSection(previous => allowedSection(patch.level!, previous));
  }

  function navigate(next: Section) {
    setFocusMode(false);
    setSection(allowedSection(preferences.level, next));
    if (next === "Page") setVisitedPage(true);
    else setPageIntent(null);
  }

  function openFromHorizon(intent: PageIntent) {
    setPageIntent(previous => previous ?? intent);
    navigate("Page");
  }

  function changeView(next: boolean) {
    setDiscoveryOpen(false);
    setEntered(next);
    setFocusMode(false);
    if (next && !everEntered) {
      setEverEntered(true);
      if (preferences.startupView !== "Horizon") {
        setSection("Page");
        setVisitedPage(true);
        setResumeOnMount(preferences.startupView === "Resume");
      }
    }
    // Move focus into the newly visible view after React updates the DOM.
    window.requestAnimationFrame(() => {
      if (!next) gatewayHeading.current?.focus();
      else (document.getElementById("page-heading")?.offsetParent ? document.getElementById("page-heading") : workspaceHeading.current)?.focus();
    });
  }

  return <>
    {closePending && <div className="close-status" role="status">Protecting latest work before closing…</div>}
    {closeError && <div className="close-status" role="alert">{closeError} <button type="button" onClick={()=>setCloseError("")}><AtlasIcon name="close"/>Dismiss</button></div>}
    <main className="gateway" hidden={entered} inert={closePending}>
      <header className="gateway-header">
        <div><p className="eyebrow">INKVELD / GENESIS</p><h1 ref={gatewayHeading} tabIndex={-1}>Gateway</h1></div>
        <p className="muted">Simplicity for everyone.</p>
      </header>
      <Settings active={!entered} preferences={preferences} patch={patchPreferences} reset={() => {
        setPreferences(resetPreferences);
        setSection("Horizon");
      }} />
      <footer className="gateway-footer">
        <p className="muted gateway-note">Preferences apply automatically. Pages stay on this device.{preferenceWarning && <span role="alert"> {preferenceWarning}</span>}</p>
        <button className="primary-action" onClick={() => changeView(true)}><AtlasIcon name="right"/>Enter workspace</button>
      </footer>
    </main>
    <div className={`workspace${focusMode ? " focus-mode" : ""}${sidebarCollapsed ? " sidebar-collapsed" : ""}`} hidden={!entered} inert={closePending}>
      <header>
        <div className="workspace-brand"><strong>INKVELD</strong>
          <button type="button" className="sidebar-toggle" aria-controls="workspace-navigation" aria-expanded={!sidebarCollapsed}
            aria-label={sidebarCollapsed ? "Show sidebar" : "Hide sidebar"} title={sidebarCollapsed ? "Show sidebar" : "Hide sidebar"}
            onClick={() => setSidebarCollapsed(value => !value)}><AtlasIcon name={sidebarCollapsed ? "sidebarOpen" : "sidebarClose"}/></button>
        </div>
        <div className="workspace-header-actions">
          <div className="discovery-host" ref={discoveryHost}>
            <button type="button" ref={discoveryButton} aria-expanded={discoveryOpen} title="Find pages (Ctrl+P)" onClick={() => setDiscoveryOpen(value => !value)}><AtlasIcon name="search"/>Find</button>
            <Discovery visible={entered && discoveryOpen} favourites={preferences.favourites} onClose={closeDiscovery}
              onOpen={id => { setDiscoveryOpen(false); openFromHorizon({ kind: "page", id, origin: "discovery" }); }}
              onNew={() => { setDiscoveryOpen(false); openFromHorizon({ kind: "new", origin: "discovery" }); }} />
          </div>
          {preferenceWarning && <span role="alert" className="muted">{preferenceWarning}</span>}
          <span className="workspace-level">{preferences.level}</span>
          <button onClick={() => changeView(false)}><AtlasIcon name="settings"/>Gateway / Settings</button>
        </div>
      </header>
      <nav id="workspace-navigation" aria-label="Workspace sections" hidden={sidebarCollapsed}>
        {availableSections(preferences.level).map(item => <button key={item}
          aria-current={section === item ? "page" : undefined} onClick={() => navigate(item)}><AtlasIcon name={sectionIcons[item]}/>{item}</button>)}
        <div className="sidebar-page-host" ref={setTabHost} />
      </nav>
      <main className={section === "Page" ? "panel page-panel" : section === "Horizon" ? "panel horizon-panel" : "panel"}>
        {entered && section === "Horizon" && <Horizon nickname={preferences.nickname} universeOpen={universeOpen} universeVisit={universeVisit} onUniverseOpenChange={setUniverseOpen} reducedMotion={preferences.reducedMotion} favourites={preferences.favourites} headingRef={workspaceHeading}
          onWrite={() => navigate("Page")} onNavigate={openFromHorizon} />}
        {entered && section === "Connections" && <Connections headingRef={workspaceHeading} onOpen={id => openFromHorizon({ kind: "page", id })} />}
        {entered && section === "Command Centre" && preferences.level === "Advanced" && <CommandCentre headingRef={workspaceHeading} />}
        {entered && section === "Workshop" && <Workshop headingRef={workspaceHeading}/> }
        {visitedPage && <div className="page-editor-host" hidden={section !== "Page"}>
          <PageEditor closeCheckpoint={closeCheckpoint} resumeOnMount={resumeOnMount} tabHost={tabHost} onShowPage={() => navigate("Page")} active={entered && section === "Page"} focusMode={focusMode} onToggleFocus={() => setFocusMode(value => !value)} preferences={preferences} onPreferences={patchPreferences} favourites={preferences.favourites} onToggleFavourite={toggleFavourite} level={preferences.level} intent={pageIntent} onReturnToDiscovery={() => { setFocusMode(false); setDiscoveryOpen(true); }} onIntentConsumed={consumed => setPageIntent(previous => previous === consumed ? null : previous)} />
        </div>}
      </main>
    </div>
  </>;
}
