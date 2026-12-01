import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "../../..");
const RUNNER = "cli.mjs";

export async function listGenerators(dir = HERE) {
  return readdirSync(dir).filter((name) => name.endsWith(".mjs") && name !== RUNNER).sort();
}

async function load(dir, name) {
  const loaded = await import(pathToFileURL(join(dir, name)).href);
  if (!Array.isArray(loaded.outputs) || typeof loaded.generate !== "function") throw new Error(`${name} must export outputs[] and generate(root)`);
  return loaded;
}

export async function collect({ root = REPO, dir = HERE } = {}) {
  const produced = new Map();
  const problems = [];
  for (const name of await listGenerators(dir)) {
    const loaded = await load(dir, name);
    const files = await loaded.generate(root);
    for (const path of files.keys()) {
      if (!loaded.outputs.includes(path)) problems.push(`${name} wrote ${path}, which is not named in its outputs[]`);
    }
    for (const path of loaded.outputs) {
      if (!files.has(path)) problems.push(`${name} names ${path} in outputs[] but did not write it`);
      else if (produced.has(path)) problems.push(`${path} is written by both ${produced.get(path).generator} and ${name}`);
      else produced.set(path, { generator: name, content: files.get(path) });
    }
  }
  return { produced, problems };
}

export async function writeInto(outDir, options = {}) {
  const { produced, problems } = await collect(options);
  for (const [path, { content }] of produced) {
    const full = join(outDir, path);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, content);
  }
  return { paths: [...produced.keys()].sort(), problems };
}

export async function compare({ root = REPO, dir = HERE } = {}) {
  const { produced, problems } = await collect({ root, dir });
  const stale = [];
  for (const [path, { content }] of produced) {
    const full = join(root, path);
    if (!existsSync(full) || readFileSync(full, "utf8") !== content) stale.push(path);
  }
  return { stale: stale.sort(), problems };
}

async function main(argv) {
  if (argv.includes("--check")) {
    const { stale, problems } = await compare();
    for (const path of stale) process.stderr.write(`stale: ${path}\n`);
    for (const problem of problems) process.stderr.write(`${problem}\n`);
    return stale.length + problems.length === 0 ? 0 : 1;
  }
  const { paths, problems } = await writeInto(REPO);
  for (const path of paths) process.stdout.write(`wrote ${path}\n`);
  for (const problem of problems) process.stderr.write(`${problem}\n`);
  return problems.length === 0 ? 0 : 1;
}

if (process.argv[1] !== undefined && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = await main(process.argv.slice(2));
}
