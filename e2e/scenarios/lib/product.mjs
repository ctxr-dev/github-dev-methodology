import { cpSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { NODE_LOOKUP_SITE, buildSandboxCopy, rewriteOnce, verifySandboxCopy } from "../../../tests/helpers/sandbox-copy.mjs";

export const REPO_ROOT = fileURLToPath(new URL("../../../", import.meta.url));
export const PLUGIN_SOURCE = join(REPO_ROOT, "plugins", "calmer");
const PLUGIN_PREFIX = "plugins/calmer/";

const underPlugin = (site) => ({ ...site, file: site.file.slice(PLUGIN_PREFIX.length) });

export const LAUNCHER_SITE = Object.freeze({
  file: `${PLUGIN_PREFIX}skills/calmer/scripts/clients/launcher.sh`,
  apply: rewriteOnce(/(\n)eval "account=~\$user"\n/, (account) => `account='${account}'\n`),
});

export const COPY_SITES = Object.freeze([underPlugin(NODE_LOOKUP_SITE), underPlugin(LAUNCHER_SITE)]);

export function installProduct({ root, account }) {
  const copyDir = join(root, "calmer");
  const options = { exportDir: PLUGIN_SOURCE, copyDir, account, sites: COPY_SITES };
  buildSandboxCopy(options);
  verifySandboxCopy(options);
  const scripts = join(copyDir, "skills", "calmer", "scripts");
  return {
    plugin: copyDir,
    scripts,
    calmer: join(scripts, "calmer.mjs"),
    launcher: join(scripts, "clients", "launcher.sh"),
    hookProcess: join(scripts, "clients", "hook-process.mjs"),
    assets: join(copyDir, "skills", "calmer", "assets"),
  };
}

export function scratchDir(prefix) {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  mkdirSync(dir, { recursive: true });
  return { dir, drop: () => rmSync(dir, { recursive: true, force: true }) };
}

export const copyTree = (from, to) => cpSync(from, to, { recursive: true, verbatimSymlinks: true });
