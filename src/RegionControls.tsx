import { useState } from "react";
import { AtlasIcon } from "./AtlasIcon";
import type { Notebook, Region } from "./documents";

/** Explicit assignment: changing the dropdown never moves a notebook. */
export function RegionAssignment({ notebook, regions, disabled, onMove }: {
  notebook: Notebook; regions: Region[]; disabled: boolean;
  onMove: (notebook: Notebook, regionId: number | null) => void;
}) {
  const [target, setTarget] = useState<number | null>(notebook.regionId);
  return <form className="region-assignment" onSubmit={event => {
    event.preventDefault();
    if (!disabled && target !== notebook.regionId) onMove(notebook, target);
  }}>
    <label>Region
      <select aria-label="Notebook region" value={target ?? ""} disabled={disabled}
        onChange={event => setTarget(event.target.value ? Number(event.target.value) : null)}>
        <option value="">Unassigned</option>
        {regions.map(region => <option key={region.id} value={region.id}>{region.name}</option>)}
      </select>
    </label>
    <button type="submit" disabled={disabled || target === notebook.regionId}><AtlasIcon name="move"/>Move notebook</button>
    <small className="muted">Only its region changes. Pages and history stay intact.</small>
  </form>;
}

export function RegionCreator({ regions, disabled, onCreate, onRename }: {
  regions: Region[]; disabled: boolean; onCreate: (name: string) => Promise<boolean>;
  onRename: (region: Region, name: string) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [renaming,setRenaming]=useState<Region|null>(null);
  const [renameName,setRenameName]=useState("");
  return <div className="region-creator">
    <div className="notebook-inspect-heading">
      <strong><AtlasIcon name="universe"/>Regions <span className="muted">{regions.length}</span></strong>
      <button type="button" disabled={disabled} aria-expanded={open} onClick={() => setOpen(value => !value)}><AtlasIcon name="plus"/>New region</button>
    </div>
    {open && <form className="notebook-create" onSubmit={async event => {
      event.preventDefault();
      if (!disabled && name.trim() && await onCreate(name)) { setName(""); setOpen(false); }
    }}>
      <input autoFocus aria-label="Region name" value={name} maxLength={80} placeholder="Region name"
        disabled={disabled} onChange={event => setName(event.target.value)}/>
      <button type="submit" disabled={disabled || !name.trim()}><AtlasIcon name="check"/>Create region</button>
    </form>}
    {regions.length>0 && <details className="region-manage"><summary>Manage region names</summary>
      {regions.map(region=><div key={region.id} className="region-name-row"><span>{region.name} · {region.notebookCount} notebooks</span>
        <button type="button" disabled={disabled} aria-label={`Rename region ${region.name}`} onClick={()=>{setRenaming(region);setRenameName(region.name);}}><AtlasIcon name="write"/>Rename</button></div>)}
      {renaming && <form className="notebook-create" onSubmit={async event=>{
        event.preventDefault();
        if(!disabled && renameName.trim() && renameName.trim()!==renaming.name && await onRename(renaming,renameName))setRenaming(null);
      }}>
        <input aria-label="New region name" maxLength={80} value={renameName} disabled={disabled} onChange={event=>setRenameName(event.target.value)}/>
        <button type="submit" disabled={disabled||!renameName.trim()||renameName.trim()===renaming.name}><AtlasIcon name="check"/>Apply name</button>
        <button type="button" disabled={disabled} onClick={()=>setRenaming(null)}><AtlasIcon name="close"/>Cancel</button>
      </form>}
    </details>}
    <p className="muted">Select a notebook below to assign it to a region.</p>
  </div>;
}
