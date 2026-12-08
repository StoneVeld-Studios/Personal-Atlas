import { traceMark } from "./inputTrace";
import { useEffect, useState } from "react";
import { documents, errorMessage } from "./documents";
import type { HorizonSnapshot } from "./horizonModel";
import type { World } from "./universeModel";
import { universeRoutes, type UniverseRoutes } from "./universeRoutes";

interface Result {
  source: number;
  snapshot: HorizonSnapshot;
  routes: UniverseRoutes | null;
  error: string;
}

/** Only read the selected saved document, on explicit inspection.
 * Older asynchronous results must never be shown on a different page or snapshot. */
export function useUniverseRoutes(source: number | null, snapshot: HorizonSnapshot, worlds: World[]) {
  const [result, setResult] = useState<Result | null>(null);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    setResult(null);
    if (source === null) return;
    let active = true;
    traceMark("universe.routes.request");
    void documents.get(source).then(document => {
      if (!active) return;
      if (document.id !== source) throw new Error("The selected page changed. Refresh the Universe and try again.");
      setResult({ source, snapshot, routes: universeRoutes(document.body, snapshot.pages, worlds), error: "" });
      traceMark("universe.routes.resolved");
    }).catch(failure => {
      if (active) {
        setResult({ source, snapshot, routes: null, error: errorMessage(failure) });
        traceMark("universe.routes.failed");
      }
    });
    return () => { active = false; };
  }, [source, snapshot, worlds, retry]);
  const current = result?.source === source && result.snapshot === snapshot ? result : null;
  return {
    routes: current?.routes ?? null,
    error: current?.error ?? "",
    loading: source !== null && current === null,
    refresh: () => { setResult(null); setRetry(value => value + 1); },
  };
}
