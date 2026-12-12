import { join } from "node:path";
import { loadSeams } from "./seams.mjs";

const [scripts, home, account] = process.argv.slice(2);
const { load, masker } = await loadSeams(scripts);
const { createFsAtomic, loadSinks } = await load("core/fs-atomic.mjs");
const { loadRegistry } = await load("core/registry/load.mjs");
const { setKey } = await load("core/config/layers.mjs");
const { WORKTREES_ROOT_KEY, defaultWorktreesRoot } = await load("core/paths.mjs");
const atomic = createFsAtomic({ sinks: loadSinks(join(scripts, "..", "assets", "sinks")), masker });
await setKey({ home, scope: "global", identity: null, atomic, registry: loadRegistry(join(scripts, "..", "assets", "registry")), key: WORKTREES_ROOT_KEY, value: defaultWorktreesRoot(account) });
