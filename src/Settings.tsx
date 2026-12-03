import { useState } from "react";
import { levels, levelInfo, textSizes, themes, writingFonts, lineSpacings, pageWidths, startupViews, editorViews, textTones, type Preferences } from "./workspace";

export default function Settings({ preferences, patch, reset }: { preferences: Preferences; patch: (value: Partial<Preferences>) => void; reset: () => void }) {
  const [confirmReset, setConfirmReset] = useState(false);
  function choice<K extends keyof Preferences>(key: K, label: string, values: readonly string[]) {
    return <label>{label}<select value={String(preferences[key])} onChange={event => patch({ [key]: event.target.value } as Partial<Preferences>)}>
      {values.map(value => <option key={value} value={value}>{value}{key === "textSize" ? "%" : ""}</option>)}
    </select></label>;
  }
  function toggle(key: "spellcheck" | "preserveLines" | "reducedMotion" | "largeControls", label: string) {
    return <label className="settings-toggle"><input type="checkbox" checked={preferences[key]} onChange={event => patch({ [key]: event.target.checked })}/>{label}</label>;
  }
  return <div className="settings-categories">
    <details open><summary>Personalization</summary>
      <label>Universe nickname <input value={preferences.nickname} maxLength={48} placeholder="Your nickname (optional)" onChange={event => patch({ nickname: event.target.value })}/></label>
      {choice("level", "Workspace level", levels)}
      <p className="muted">{levelInfo[preferences.level]}</p>
      {choice("startupView", "Open after Gateway", startupViews)}
      <p className="muted">Resume opens your last saved page unless a recovered draft needs attention.</p>
    </details>
    <details><summary>Appearance</summary>
      {choice("theme", "Theme", themes)}
      {choice("textSize", "Workspace text size", textSizes)}
      {choice("textTone", "Page text colour", textTones)}
    </details>
    <details><summary>Writing & editing</summary>
      {choice("writingFont", "Writing font", writingFonts)}
      {choice("lineSpacing", "Line spacing", lineSpacings)}
      {choice("pageWidth", "Page width", pageWidths)}
      {choice("editorView", "Default page view", editorViews)}
      {toggle("spellcheck", "Spellcheck (system dictionary where available)")}
      {toggle("preserveLines", "Keep lyric and poetry line breaks in Preview")}
    </details>
    <details><summary>Accessibility</summary>
      {choice("textSize", "Workspace text size", textSizes)}
      {toggle("reducedMotion", "Reduce motion")}
      {toggle("largeControls", "Larger controls")}
      <p className="muted">High contrast is available under Appearance.</p>
    </details>
    <details><summary>Keyboard shortcuts</summary>
      <dl className="shortcut-list">
        <dt>Save page</dt><dd>Ctrl+S</dd>
        <dt>Find pages</dt><dd>Ctrl+P</dd>
        <dt>Find / replace in page</dt><dd>Ctrl+F</dd>
        <dt>Leave Focus mode</dt><dd>Escape</dd>
        <dt>Undo / redo document text</dt><dd>Ctrl+Z / Ctrl+Shift+Z</dd>
      </dl>
    </details>
    <details><summary>Storage & recovery</summary>
      <p>Pages stay on this device. Draft recovery is automatic; Save page creates a revision. Use Page → Tools for backups, previous versions and Markdown files.</p>
      <p className="muted">Recovery is not a substitute for an independent backup.</p>
    </details>
    <details><summary>Privacy & security</summary><p>Page storage and search are local. No account is needed. Preview does not execute raw HTML or open external page links.</p></details>
    <details><summary>About Atlas</summary><p>Personal Atlas · v0.1.0 development preview · Mission 003</p></details>
    <div className="settings-reset">
      {confirmReset ? <><p>Reset workspace and writing preferences? Your pages, favourites and nickname will stay.</p><button type="button" onClick={() => { reset(); setConfirmReset(false); }}>Reset preferences</button><button type="button" onClick={() => setConfirmReset(false)}>Cancel</button></> : <button type="button" onClick={() => setConfirmReset(true)}>Reset preferences…</button>}
    </div>
  </div>;
}
