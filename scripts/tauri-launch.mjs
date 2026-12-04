/**
 * Apply the known WebKit rendering workaround only to WSL development launches.
 * Caller overrides remain authoritative; native Linux and Windows are unchanged.
 */
import { platform, release } from "node:os";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export function compatibilityEnvironment(args, environment, hostPlatform, kernelRelease) {
  const isWsl = hostPlatform === "linux" && (/microsoft|wsl/i.test(kernelRelease) || Boolean(environment.WSL_DISTRO_NAME));
  if (args[0] !== "dev" || !isWsl || environment.ATLAS_WSL_COMPAT === "0") return {};
  return Object.fromEntries(
    ["WEBKIT_DISABLE_DMABUF_RENDERER", "WEBKIT_DISABLE_COMPOSITING_MODE"]
      .filter(key => environment[key] === undefined)
      .map(key => [key, "1"])
  );
}

async function launch() {
  const args = process.argv.slice(2);
  const overrides = compatibilityEnvironment(args, process.env, platform(), release());
  Object.assign(process.env, overrides);
  if (Object.keys(overrides).length) {
    console.info("Atlas: WSL WebKit compatibility enabled for this development launch.");
  }
  // Run the official locked Tauri CLI in this process, without shell interpolation.
  const { default: cli } = await import("@tauri-apps/cli");
  await cli.run(args, "npm run tauri");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  launch().catch(error => {
    console.error("Atlas launcher:", error instanceof Error ? error.message : "Unable to run Tauri CLI.");
    process.exitCode = 1;
  });
}
