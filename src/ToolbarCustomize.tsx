import { useState } from "react";
import { AtlasIcon } from "./AtlasIcon";
import { commandIds, editorCommands, reorderPin, toolbarPresets, type EditorCommandId, type ToolbarPreset } from "./editorCommands";

/** Local, declarative preferences only. No macros, scripts or document edits. */
export default function ToolbarCustomize({ pins, onChange }: {
  pins: readonly EditorCommandId[]; onChange: (pins: EditorCommandId[]) => void;
}) {
  const [query, setQuery] = useState("");
  const filter = query.trim().toLocaleLowerCase();
  const ordered = [...pins, ...commandIds.filter(id => !pins.includes(id))];
  return <div className="toolbar-customize">
    <label>Workflow starting point <select aria-label="Toolbar preset" value="" onChange={event => {
      const preset = event.target.value;
      if (Object.hasOwn(toolbarPresets, preset)) onChange([...toolbarPresets[preset as ToolbarPreset]]);
    }}>
      <option value="" disabled>Choose a preset…</option>
      {Object.keys(toolbarPresets).map(preset => <option key={preset}>{preset}</option>)}
    </select></label>
    <p className="muted">Choose the commands you want. Unpinned tools remain in Format. Save, Undo, Redo and font selectors stay accessible.</p>
    <input aria-label="Find toolbar command" placeholder="Find a command…" value={query} onChange={event => setQuery(event.target.value)}/>
    <div className="toolbar-command-list">
      {ordered.filter(id => (editorCommands[id].label + " " + editorCommands[id].category).toLocaleLowerCase().includes(filter)).map(id => {
        const command = editorCommands[id], index = pins.indexOf(id);
        return <div className="toolbar-command-row" key={id}>
          <label><input type="checkbox" checked={index >= 0} onChange={event => onChange(event.target.checked ? [...pins, id] : pins.filter(pin => pin !== id))}/><AtlasIcon name={command.icon}/>{command.label}</label>
          {index >= 0 && <><button type="button" aria-label={`Move ${command.label} earlier`} disabled={index === 0} onClick={() => onChange(reorderPin(pins,id,-1))}><AtlasIcon name="up"/></button>
          <button type="button" aria-label={`Move ${command.label} later`} disabled={index === pins.length - 1} onClick={() => onChange(reorderPin(pins,id,1))}><AtlasIcon name="down"/></button></>}
        </div>;
      })}
    </div>
    <button type="button" onClick={() => onChange([...toolbarPresets.General])}><AtlasIcon name="refresh"/>Restore general defaults</button>
  </div>;
}
