import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { EXIT, GateError } from "./errors.mjs";
import { OWNERSHIP_FILE, gatePrefixes, parseTree } from "./fingerprint.mjs";
import { git, showFile } from "./git.mjs";

const SKIPPED_MODES = new Set(["120000", "160000"]);

export class NoToolingError extends GateError {
  constructor(message = "the base tip has no gate tooling, so the owner merges this") {
    super(message, EXIT.ownerOnly);
    this.name = "NoToolingError";
  }
}

function readBlobs(cwd, ids) {
  if (ids.length === 0) return [];
  const input = Buffer.from(`${ids.join("\n")}\n`);
  const { stdout } = git(cwd, ["cat-file", "--batch"], { input, encoding: "buffer" });
  const blobs = [];
  let offset = 0;
  for (const id of ids) {
    const headerEnd = stdout.indexOf(0x0a, offset);
    const [, type, size] = stdout.toString("latin1", offset, headerEnd).split(" ");
    if (type !== "blob") throw new GateError(`git cat-file did not return the blob ${id}`);
    const start = headerEnd + 1;
    blobs.push(stdout.subarray(start, start + Number(size)));
    offset = start + Number(size) + 1;
  }
  return blobs;
}

export function materialize({ cwd, commit, prefixes, dir }) {
  const { stdout } = git(cwd, ["ls-tree", "-r", "-z", "--full-tree", commit, "--", ...prefixes]);
  const files = parseTree(stdout).filter(({ mode }) => !SKIPPED_MODES.has(mode));
  const contents = readBlobs(cwd, files.map(({ blob }) => blob));
  files.forEach(({ mode, path }, index) => {
    const target = join(dir, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, contents[index], { mode: mode === "100755" ? 0o755 : 0o644 });
  });
}

export async function runFromBase({ cwd, base, entry, argv, io, context }) {
  if (showFile(cwd, base, OWNERSHIP_FILE) === null) throw new NoToolingError();
  const dir = mkdtempSync(join(tmpdir(), "gate-base-"));
  try {
    materialize({ cwd, commit: base, prefixes: gatePrefixes(cwd, base), dir });
    const file = join(dir, "tests", "tools", "gate", entry);
    if (!existsSync(file)) throw new NoToolingError();
    const { main } = await import(pathToFileURL(file).href);
    return await main(argv, io, context);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
