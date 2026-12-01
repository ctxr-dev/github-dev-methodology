import { dirname, join } from "node:path";
import { isatty } from "node:tty";
import { fileURLToPath } from "node:url";
import { createExec } from "../exec.mjs";
import { createFsAtomic, loadSinks } from "../fs-atomic.mjs";
import { currentMasker } from "../output.mjs";
import { accountFolder, calmerHome } from "../paths.mjs";
import { loadRegistry } from "../registry/load.mjs";
import { loadCustomProfiles, loadProfiles } from "../registry/profiles.mjs";
import { identityFeed } from "./identity-feed.mjs";

export const ASSETS_DIR = join(dirname(fileURLToPath(import.meta.url)), "../../../assets");

const once = (make) => {
  let made;
  return () => (made ??= { value: make() }).value;
};

function allProfiles(home) {
  const builtIn = loadProfiles(join(ASSETS_DIR, "profiles"));
  return new Map([...builtIn, ...loadCustomProfiles({ home, builtIn })]);
}

export function configContext(ctx = {}) {
  const account = ctx.account ?? accountFolder();
  const home = ctx.home ?? calmerHome(account);
  const cwd = ctx.cwd ?? process.cwd();
  const exec = once(() => ctx.exec ?? createExec({ home }));
  const registry = once(() => ctx.registry ?? loadRegistry(join(ASSETS_DIR, "registry")));
  const atomic = once(() => ctx.atomic ?? createFsAtomic({ sinks: loadSinks(join(ASSETS_DIR, "sinks")) }));
  const profiles = once(() => ctx.profiles ?? allProfiles(home));
  const identity = once(() => (ctx.identity !== undefined ? ctx.identity : (identityFeed({ exec: exec(), cwd })?.identity ?? null)));
  return {
    home,
    account,
    processEnv: ctx.env ?? process.env,
    scriptPath: ctx.scriptPath,
    template: ctx.template,
    cwd,
    now: ctx.now ?? Date.now(),
    session: ctx.session ?? null,
    isTerminal: ctx.isTerminal ?? (isatty(0) && isatty(1)),
    mask: ctx.mask ?? ((text) => currentMasker().mask(text)),
    masker: ctx.masker,
    get exec() {
      return exec();
    },
    get registry() {
      return registry();
    },
    get atomic() {
      return atomic();
    },
    get profiles() {
      return profiles();
    },
    get identity() {
      return identity();
    },
  };
}
