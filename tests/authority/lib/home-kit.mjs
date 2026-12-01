import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadProtectedFacts } from "../../../plugins/calmer/skills/calmer/scripts/core/authority/protected.mjs";
import { contextOf } from "./decide-kit.mjs";

export function buildHome({ settings = true, sentinel = true, homeName = ".calmer" } = {}) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "authority-home-")));
  const account = join(root, "account");
  const calmerHome = join(account, homeName);
  const cwd = join(account, "work", "repo");
  mkdirSync(join(calmerHome, "state"), { recursive: true });
  mkdirSync(cwd, { recursive: true });
  if (sentinel) {
    writeFileSync(join(account, ".calmer.configured"), `${calmerHome}\n`);
    symlinkSync(join(account, ".calmer.configured"), join(cwd, "sentinel-link"));
  }
  if (settings) writeFileSync(join(calmerHome, "config.json"), "{}");
  writeFileSync(join(calmerHome, "state", "switch.json"), "{}");
  return { root, account, calmerHome, cwd, remove: () => rmSync(root, { recursive: true, force: true }) };
}

export const factsOf = (home, extra = {}) => ({ ...loadProtectedFacts({ account: home.account, env: {}, cwd: home.cwd }), ...extra });

export const wiredContext = (home, extra = {}) => contextOf({ cwd: home.cwd, account: home.account, env: {}, calmerHome: home.calmerHome, protectedFacts: factsOf(home), ...extra });

export const bareContext = (home, extra = {}) => contextOf({ cwd: home.cwd, account: home.account, env: {}, ...extra });

export const NO_HITS = () => ({ hits: [], exempt: false, exemptUnits: [] });
