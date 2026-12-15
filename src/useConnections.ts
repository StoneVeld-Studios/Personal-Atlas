import { useEffect, useState } from "react";
import { documents, errorMessage } from "./documents";
import { pageFacts, type ConnectionSnapshot } from "./connectionsModel";

interface IndexState { snapshot: ConnectionSnapshot | null; loading: boolean; error: string; version?: unknown; }

/** Read saved data only, in small batches; discard old results on close or refresh. */
export function useConnections(enabled: boolean, version: unknown = 0) {
  const [state, setState] = useState<IndexState>({ snapshot: null, loading: false, error: "" });
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!enabled) { setState({ snapshot: null, loading: false, error: "" }); return; }
    let active = true;
    setState({ snapshot: null, loading: true, error: "" });
    async function read() {
      const [pages, notebooks] = await Promise.all([documents.list(), documents.notebooks()]);
      const facts: ConnectionSnapshot["facts"] = new Map();
      for (let offset = 0; offset < pages.length && active; offset += 4) {
        const batch = await Promise.all(pages.slice(offset, offset + 4).map(page => documents.get(page.id)));
        if (!active) return;
        for (const page of batch) facts.set(page.id, pageFacts(page.body, pages));
      }
      if (active) setState({ snapshot: { pages, notebooks, facts }, loading: false, error: "", version });
    }
    void read().catch(failure => {
      if (active) setState({ snapshot: null, loading: false, error: errorMessage(failure), version });
    });
    return () => { active = false; };
  }, [enabled, retry, version]);
  const current = enabled && state.version === version ? state : { snapshot:null, loading:enabled, error:"" };
  return { ...current, refresh: () => setRetry(value => value + 1) };
}
