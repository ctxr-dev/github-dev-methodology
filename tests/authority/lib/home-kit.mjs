import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadProtectedFacts } from "../../../plugins/calmer/skills/calmer/scripts/core/authority/protected.mjs";
import { contextOf } from "./decide-kit.mjs";

export function buildHome({ settings = true, sentinel = true } = {}) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "authority-home-")));
  const account = join(root, "account");
  const calmerHome = join(account, ".calmer");
  const cwd = join(account, "work", "repo");
  mkdirSync(join(calmerHome, "state"), { recursive: true });
  mkdirSync(cwd, { recursive: true });
  if (sentinel) writeFileSync(join(account, ".calmer.configured"), `${calmerHome}\n`);
  if (settings) writeFileSync(join(calmerHome, "config.json"), "{}");
  writeFileSync(join(calmerHome, "state", "switch.json"), "{}");
  return { root, account, calmerHome, cwd, remove: () => rmSync(root, { recursive: true, force: true }) };
}

export const factsOf = (home) => loadProtectedFacts({ account: home.account, env: {}, cwd: home.cwd });

export const wiredContext = (home, extra = {}) => contextOf({ cwd: home.cwd, account: home.account, env: {}, calmerHome: home.calmerHome, protectedFacts: factsOf(home), ...extra });
