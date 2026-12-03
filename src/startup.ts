/** Start the UI independently of its module graph so failed imports are visible. */
const startupStatus = document.getElementById("atlas-startup");
const detail = document.getElementById("atlas-startup-detail");
const root = document.getElementById("root");

let mounted = false;
let failed = false;

function showFailure(code: string, error: unknown) {
  failed = true;
  // Keep private document content out of the recovery screen and logs.
  console.error("Atlas startup failure:", code, error instanceof Error ? error.name : typeof error);
  if (startupStatus) startupStatus.hidden = false;
  if (root) root.hidden = true;
  if (detail) detail.textContent = `Atlas could not start (${code}). Close the window and restart. Your saved pages have not been reset.`;
}

const timeout = window.setTimeout(() => {
  if (!mounted && !failed && detail) {
    detail.textContent = "Atlas is still starting. If this message persists, close the window and report STARTUP-TIMEOUT.";
  }
}, 10000);

void import("./main").then(({ mountAtlas }) => {
  if (!root) throw new Error("Missing application root");
  mountAtlas(root, () => {
    if (failed) return;
    mounted = true;
    window.clearTimeout(timeout);
    if (startupStatus) startupStatus.hidden = true;
    root.hidden = false;
  }, error => showFailure("RENDER", error));
}).catch(error => {
  window.clearTimeout(timeout);
  showFailure("MODULE", error);
});

export {};
