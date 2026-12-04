import { StrictMode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles.css";

/** Report successful React mounting only after the initial render commits. */
function MountedApp({ onMounted }: { onMounted: () => void }) {
  useEffect(onMounted, [onMounted]);
  return <App />;
}

export function mountAtlas(root: HTMLElement, onMounted: () => void, onFailure: (error: unknown) => void) {
  createRoot(root, { onUncaughtError: onFailure }).render(
    <StrictMode><MountedApp onMounted={onMounted} /></StrictMode>,
  );
}
