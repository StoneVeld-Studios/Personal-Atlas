import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";

// Use the Linux CI runner's existing Chrome, not a shipped dependency.
const browser = process.env.ATLAS_LAYOUT_BROWSER || (process.env.GITHUB_ACTIONS === "true" && process.platform === "linux" ? "google-chrome" : "");
const css = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
const cases = [
  [1366, 768, 100, "visual"], [1366, 768, 125, "visual"],
  [1366, 768, 100, "editing"], [800, 550, 100, "editing"],
  [1366, 768, 150, "visual"], [1366, 768, 200, "editing"],
  [1024, 640, 100, "write"], [1024, 640, 125, "preview"],
  [1280, 720, 80, "visual"], [800, 550, 100, "focus"],
  [1366, 768, 100, "split"], [1366, 768, 100, "split-collapsed"],
  [1366, 768, 100, "split-focus"], [800, 550, 100, "split-collapsed"],
  [1366, 768, 150, "split-collapsed"], [680, 550, 100, "split-collapsed"],
];

/** Reproduce the editor's layout hierarchy with the production stylesheet. */
function fixture(scale, mode) {
  const long = "<p>Long document text with headings and paragraphs.</p>".repeat(100);
  const preview = '<div class="markdown-preview visual-render">' + long + "</div>";
  const editor = '<section class="visual-block-editor"><div class="visual-block-header"><strong>Selected block</strong><button>Done</button></div><div class="visual-block-actions"><button>Move up</button><button>Move down</button><button>Duplicate</button></div><textarea>Sample text</textarea><small>Live preview</small></section>';
  const split = mode.startsWith("split");
  const collapsed = mode === "split-collapsed";
  const surface = mode === "write" || split ? '<div class="write-layout' + (split ? ' write-layout-split' : '') + '"><div class="write-surface"><div class="editor-margin" style="width:4ch"></div><textarea id="document-body" wrap="off">' + "Long document line\n".repeat(100) + "</textarea></div>" + (split ? '<section class="live-preview"><div class="live-preview-heading">Live preview</div><div class="markdown-preview">' + long + '</div></section>' : '') + "</div>"
    : mode === "preview" ? '<div class="markdown-preview">' + long + "</div>"
    : '<div class="visual-writing"><div class="visual-columns' + (mode === "editing" ? " editing" : "") + '">' + preview
      + (mode === "editing" ? editor : "") + "</div></div>";
  const tools = ["Outline · 6", "Paragraph", "Print / PDF", "Find / replace", "Format", "Heading", "Jump link"]
    .map(label => "<button>" + label + "</button>").join("");
  return `<!doctype html><html data-text-size="${scale}" data-page-width="Reading"><head><style>${css}</style></head><body>
    <div class="workspace${mode === "focus" || mode === "split-focus" ? " focus-mode" : ""}${collapsed ? " sidebar-collapsed" : ""}">
      <header><strong>Inkveld</strong><button>Gateway / Settings</button></header>
      <nav ${collapsed ? "hidden" : ""}><button>Horizon</button><button>Page</button></nav>
      <main class="panel page-panel"><div class="page-editor-host"><section class="page-editor">
        <div class="document-workspace">
          <div class="document-toolbar"><button>New page</button><button>Open saved page</button><button>Notebooks</button><button>Tools</button><button>Save page</button></div>
          <div class="document-content">
            <div class="document-identity"><div class="document-title-row"><label>Title</label><input value="Review"></div><button>Focus</button></div>
            <div class="editor-mode"><button>Write</button><button>Visual</button><button>Preview</button><div class="writing-tools">${tools}</div></div>
            ${surface}
            <div class="page-metrics"><span>500 words</span><button>Backlinks</button><span class="page-save-status">Unsaved changes · draft protected</span><span class="page-notice">Formatting updated.</span></div>
            <div class="editor-status"><p>Recovery status</p></div>
          </div>
        </div>
      </section></div></main>
    </div></body></html>`;
}

/** Executed in a disposable browser, using real layout and scrolling measurements. */
async function checkLayouts(samples) {
  const errors = [];
  for (const { width, height, scale, mode, html } of samples) {
    const frame = document.createElement("iframe");
    frame.width = width;
    frame.height = height;
    const ready = new Promise(resolve => { frame.onload = resolve; });
    frame.srcdoc = html;
    document.body.append(frame);
    await ready;
    const d = frame.contentDocument;
    const surface = d.querySelector(".document-content > .write-layout, .document-content > textarea, .document-content > .markdown-preview, .visual-writing");
    const metrics = d.querySelector(".page-metrics");
    const live = d.querySelector(".visual-render, .write-surface > textarea") || surface;
    const panel = d.querySelector(".page-panel");
    const a = surface.getBoundingClientRect(), b = metrics.getBoundingClientRect(), r = live.getBoundingClientRect();
    const label = `${width}x${height} ${scale}% ${mode}`;
    if (a.height < 100 || a.bottom > b.top + 1 || r.bottom > b.top + 1 || live.scrollHeight <= live.clientHeight) {
      errors.push(`${label}: surface=${a.bottom} live=${r.bottom} footer=${b.top}`);
    }
    if (mode.startsWith("split")) {
      const rendered = d.querySelector(".live-preview .markdown-preview");
      const p = rendered.getBoundingClientRect();
      const sideBySide = width > 900 && scale < 150;
      if (rendered.scrollHeight <= rendered.clientHeight || p.bottom > b.top + 1 ||
          (sideBySide ? p.left < r.right - 1 : p.top < r.bottom - 1)) errors.push(label + ": split layout incorrect");
      if (mode === "split-collapsed") {
        const workspace = d.querySelector(".workspace");
        if (d.querySelector("nav").getClientRects().length || Math.abs(panel.getBoundingClientRect().width - workspace.getBoundingClientRect().width) > 1) errors.push(label + ": sidebar did not collapse");
      }
    }
    panel.scrollTop = panel.scrollHeight;
    if (metrics.getBoundingClientRect().bottom > panel.getBoundingClientRect().bottom + 1) errors.push(`${label}: footer inaccessible`);
    frame.remove();
  }
  return errors.length ? errors.join(" | ") : "PASS " + samples.length;
}

test("writing surface and status never overlap in a real browser", { skip: !browser }, () => {
  const dir = mkdtempSync(join(tmpdir(), "atlas-layout-"));
  try {
    const path = join(dir, "layout.html");
    const samples = cases.map(([width, height, scale, mode]) => ({ width, height, scale, mode, html: fixture(scale, mode) }));
    // srcdoc isolates viewport sizes, with no network requests or native bridge.
    const data = JSON.stringify(samples).replaceAll("<", "\\u003c");
    writeFileSync(path, `<!doctype html><body><pre id="result">PENDING</pre><script>
      (${checkLayouts.toString()})(${data}).then(value => document.getElementById("result").textContent = value)
        .catch(error => document.getElementById("result").textContent = String(error));
    </script>`);
    const run = spawnSync(browser, ["--headless", "--disable-gpu", "--disable-dev-shm-usage", "--user-data-dir=" + join(dir, "profile"), "--virtual-time-budget=10000", "--dump-dom", pathToFileURL(path).href], { encoding: "utf8", timeout: 30000, maxBuffer: 4 * 1024 * 1024 });
    assert.equal(run.error, undefined);
    assert.equal(run.status, 0, run.stderr);
    assert.match(run.stdout, new RegExp('<pre id="result">PASS ' + samples.length + '</pre>'), run.stdout.match(/<pre id="result">[^<]*/)?.[0] ?? "No layout result");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
