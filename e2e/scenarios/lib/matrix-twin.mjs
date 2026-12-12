import { join } from "node:path";
import { loadSeams } from "./seams.mjs";

const [scripts, home, from, to] = process.argv.slice(2);
const identityOf = (id) => {
  const [host, owner, repo] = id.split("/");
  return { host, owner, repo };
};
const { load, masker } = await loadSeams(scripts);
const { createFsAtomic, loadSinks } = await load("core/fs-atomic.mjs");
const { loadRegistry } = await load("core/registry/load.mjs");
const { readLayer, stampOf, writeLayer } = await load("core/config/layers.mjs");
const atomic = createFsAtomic({ sinks: loadSinks(join(scripts, "..", "assets", "sinks")), masker });
const registry = loadRegistry(join(scripts, "..", "assets", "registry"));
const source = readLayer({ home, scope: "repo", identity: identityOf(from), atomic, registry });
if (source === undefined) {
  process.stderr.write(`the repository ${from} has no layer to mirror\n`);
  process.exit(1);
}
const twin = identityOf(to);
const layer = { v: source.v, scope: stampOf("repo", twin), set: { ...source.set, ...source.unknown }, active: source.active };
await writeLayer({ home, scope: "repo", identity: twin, atomic, layer });
