import ToolbarCustomize from "./ToolbarCustomize";
import InputTraceControls from "./InputTraceControls";
import { AtlasIcon, settingsIcons } from "./AtlasIcon";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { levels, levelInfo, textSizes, themes, writingFonts, lineSpacings, pageWidths, startupViews, editorViews, textTones, keyboardProfiles, type Preferences } from "./workspace";
import { settingGroups, searchSettings, type SettingGroupId, type SettingItemId } from "./settingsModel";

/** Uses the actual active CSS palette, so the preview cannot drift from the workspace. */
function ThemePreview({ theme }: { theme: Preferences["theme"] }) {
  return <figure className="settings-theme-preview" aria-label={`Live preview of ${theme} theme`}>
    <figcaption><strong>Live workspace preview</strong><small>{theme}</small></figcaption>
    <div className="theme-preview-window">
      <div className="theme-preview-header"><strong>Personal Atlas</strong><span>● Saved locally</span></div>
      <div className="theme-preview-body">
        <div className="theme-preview-nav"><span>Horizon</span><strong>Page</strong><span>Connections</span></div>
        <div className="theme-preview-page">
          <strong>Every page starts somewhere.</strong>
          <p>Your ideas, your space, your universe.</p>
          <div className="theme-preview-swatches" aria-hidden="true"><i/><i/><i/><i/></div>
        </div>
      </div>
    </div>
  </figure>;
}

export default function Settings({ preferences, patch, reset, active = true }: {
  preferences: Preferences; patch: (value: Partial<Preferences>) => void; reset: () => void; active?: boolean;
}) {
  const [category, setCategory] = useState<SettingGroupId>("personal");
  const [query, setQuery] = useState("");
  const [confirmReset, setConfirmReset] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const searchField = useRef<HTMLInputElement>(null);
  const searching = query.trim().length > 0;
  const results = searchSettings(query);
  const displayed = searching ? results : results.filter(group => group.id === category);
  const count = results.reduce((total, group) => total + group.items.length, 0);

  useEffect(() => {
    panel.current?.scrollTo({ top: 0 });
    setConfirmReset(false);
  }, [category, query]);
  useEffect(() => {
    if (!active) { setConfirmReset(false); setQuery(""); }
  }, [active]);

  function chooseCategory(id: SettingGroupId) {
    setCategory(id);
    setQuery("");
  }

  function choice<K extends keyof Preferences>(key: K, label: string, values: readonly string[]) {
    return <label className="settings-option"><span>{label}</span><select value={String(preferences[key])} onChange={event => patch({ [key]: event.target.value } as Partial<Preferences>)}>
      {values.map(value => <option key={value} value={value}>{value}{key === "textSize" ? "%" : ""}</option>)}
    </select></label>;
  }
  function toggle(key: "spellcheck" | "preserveLines" | "reducedMotion" | "largeControls" | "showLineNumbers" | "showLineChanges" | "highlightCurrentLine", label: string) {
    return <label className="settings-option settings-toggle"><input type="checkbox" checked={preferences[key]} onChange={event => patch({ [key]: event.target.checked })}/><span>{label}</span></label>;
  }
  const controls: Record<SettingItemId, ReactNode> = {
    nickname: <><label className="settings-option"><span>Workspace name</span><input value={preferences.nickname} maxLength={48} placeholder="e.g. My Universe" onChange={event => patch({ nickname: event.target.value })}/></label><p className="muted">Name your personal space on Horizon. This is not a user account or login.</p></>,
    level: <>{choice("level", "Workspace level", levels)}<small className="settings-hint">{levelInfo[preferences.level]}</small></>,
    startupView: <>{choice("startupView", "Open after Gateway", startupViews)}{preferences.startupView === "Resume" && <small className="settings-hint">Resume prioritizes unsaved draft recovery.</small>}</>,
    theme: choice("theme", "Theme", themes),
    textTone: choice("textTone", "Page text colour", textTones),
    highlightCurrentLine: <>{toggle("highlightCurrentLine", "Highlight current line")}<small className="settings-hint">Subtle background for the caret line in Write with word wrap off.</small></>,
    showLineNumbers: <>{toggle("showLineNumbers", "Show line numbers")}<small className="settings-hint">Available in Write when word wrap is off.</small></>,
    showLineChanges: <>{toggle("showLineChanges", "Show saved and unsaved line differences")}<small className="settings-hint">Available in Write when word wrap is off. Saved markers compare the most recent successful save in this editing session.</small></>,
    toolbarPins: <ToolbarCustomize pins={preferences.toolbarPins} onChange={toolbarPins => patch({toolbarPins})}/>,
    writingFont: choice("writingFont", "Writing font", writingFonts),
    lineSpacing: choice("lineSpacing", "Line spacing", lineSpacings),
    pageWidth: choice("pageWidth", "Page width", pageWidths),
    editorView: choice("editorView", "Default page view", editorViews),
    spellcheck: toggle("spellcheck", "Spellcheck (system dictionary where available)"),
    preserveLines: toggle("preserveLines", "Keep lyric and poetry line breaks in Preview"),
    textSize: choice("textSize", "Workspace text size", textSizes),
    reducedMotion: toggle("reducedMotion", "Reduce motion"),
    largeControls: toggle("largeControls", "Larger controls"),
    contrastHelp: <div className="settings-option"><span>High contrast theme</span><button type="button" onClick={() => chooseCategory("appearance")}><AtlasIcon name="appearance"/>Appearance →</button></div>,
    keyboardProfile: <>{choice("keyboardProfile", "Keyboard profile", keyboardProfiles)}<p className="muted">Standard keeps native selection shortcuts. Movement enables Ctrl+Shift+Arrow in Write. The Move selection menu works in either profile.</p></>,
    shortcuts: <dl className="shortcut-list">
      <dt>Save page</dt><dd>Ctrl+S</dd>
      <dt>Find pages</dt><dd>Ctrl+P</dd>
      <dt>Find / replace in page</dt><dd>Ctrl+F</dd>
      <dt>Leave Focus mode</dt><dd>Escape</dd>
      <dt>Undo / redo document text</dt><dd>Ctrl+Z / Ctrl+Shift+Z</dd>
      {preferences.keyboardProfile === "Movement" && <><dt>Move selected text in Write</dt><dd>Ctrl+Shift+Arrow</dd></>}
    </dl>,
    storage: <><p>Pages stay on this device. Draft recovery is automatic; Save page creates a revision.</p><p>Page → Tools offers backups, previous versions and Markdown files.</p><p className="muted">Recovery is not a substitute for an independent backup.</p></>,
    privacy: <><p>Page storage and search are local. No account is needed. Preview does not execute raw HTML or open external page links.</p>{preferences.level === "Advanced" && <InputTraceControls active={active}/>}</>,
    version: <p>Personal Atlas · v0.1.0 development preview · Mission 004</p>,
    reset: <div className="settings-reset">
      {confirmReset ? <><p>Reset workspace and writing preferences? Your pages, favourites and workspace name will stay.</p><div className="settings-reset-actions"><button className="reset-action" type="button" onClick={() => { reset(); setConfirmReset(false); }}><AtlasIcon name="refresh"/>Confirm reset</button><button type="button" onClick={() => setConfirmReset(false)}><AtlasIcon name="close"/>Cancel</button></div></> : <button className="reset-action" type="button" onClick={() => setConfirmReset(true)}><AtlasIcon name="refresh"/>Reset preferences…</button>}
    </div>,
  };
  return <div className="settings-shell">
    <div className="settings-search">
      <label className="visually-hidden" htmlFor="settings-search">Search settings</label>
      <input ref={searchField} id="settings-search" type="search" value={query} placeholder="Search settings…" onChange={event => setQuery(event.target.value)} onKeyDown={event => {
        if (event.key === "Escape" && query) { event.stopPropagation(); setQuery(""); }
      }}/>
      {query && <button type="button" onClick={() => { setQuery(""); searchField.current?.focus(); }}><AtlasIcon name="close"/>Clear</button>}
    </div>
    <div className="settings-layout">
      <nav className="settings-category-nav" aria-label="Settings categories">
        {settingGroups.map(group => <button type="button" key={group.id} aria-current={!searching && category === group.id ? "page" : undefined} onClick={() => chooseCategory(group.id)}><AtlasIcon name={settingsIcons[group.id]}/>{group.name}</button>)}
      </nav>
      <div className="settings-categories" ref={panel} tabIndex={0} aria-label="Settings options">
        {searching && <p className="settings-search-status" role="status">{count} matching {count === 1 ? "setting" : "settings"}</p>}
        {!displayed.length && <p className="muted">No matching settings. Try “theme”, “font” or “backup”.</p>}
        {displayed.map(group => <section className="settings-category" key={group.id} aria-labelledby={`setting-group-${group.id}`}>
          <h2 id={`setting-group-${group.id}`}>{group.name}</h2>
          <div className="settings-option-list">
            {group.items.map(item => <div className="settings-item" key={item.id}>{controls[item.id as SettingItemId]}</div>)}
          </div>
          {group.id === "appearance" && <ThemePreview theme={preferences.theme}/>}
        </section>)}
      </div>
    </div>
  </div>;
}
