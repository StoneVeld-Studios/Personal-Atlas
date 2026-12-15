/** An editor close checkpoint holds its write lock until native close succeeds,
 * or until a failure releases it for retry. */
export type CloseCheckpoint = () => Promise<{generation:number; release:()=>void}>;

/** Never clear recovery from a window that has not opened the editor.
 * Do not close if a mounted editor cannot provide a current checkpoint. */
export async function completeSafeClose(editorMounted:boolean, checkpoint:CloseCheckpoint|null,
  readRecovery:()=>Promise<{generation:number}>, finish:(generation:number)=>Promise<void>):Promise<void> {
  let release:(()=>void)|undefined;
  try {
    if (editorMounted && !checkpoint) throw new Error("Editor is still initializing. Try closing again.");
    const confirmed = checkpoint ? await checkpoint() : await readRecovery();
    if ("release" in confirmed) release=confirmed.release as ()=>void;
    if (!Number.isSafeInteger(confirmed.generation) || confirmed.generation<0) throw new Error("Invalid recovery generation.");
    await finish(confirmed.generation);
  } catch (error) {
    release?.();
    throw error;
  }
}
