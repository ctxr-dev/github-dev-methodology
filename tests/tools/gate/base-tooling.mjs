import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { EXIT, GateError } from "./errors.mjs";
import { OWNERSHIP_FILE, gatePrefixes, parseTree } from "./fingerprint.mjs";
import { git, showFile } from "./git.mjs";

const NO_TOOLING = "the base tip has no gate tooling, so the owner merges this";
const SKIPPED_MODES = new Set(["120000", "160000"]);

export function materialize({ cwd, commit, prefixes, dir }) {
  const { stdout } = git(cwd, ["ls-tree", "-r", "-z", "--full-tree", commit, "--", ...prefixes]);
  for (const { mode, blob, path } of parseTree(stdout)) {
    if (SKIPPED_MODES.has(mode)) continue;
    const target = join(dir, path);
    mkdirSync(dirname(target), { recursive: true });
    const content = git(cwd, ["cat-file", "blob", blob], { encoding: "buffer" }).stdout;
    writeFileSync(target, content, { mode: mode === "100755" ? 0o755 : 0o644 });
  }
}

const importFrom = (dir, file) => import(pathToFileURL(join(dir, "tests", "tools", "gate", file)).href);

export async function loadBaseTooling({ cwd, base }) {
  if (showFile(cwd, base, OWNERSHIP_FILE) === null) throw new GateError(NO_TOOLING, EXIT.ownerOnly);
  const dir = mkdtempSync(join(tmpdir(), "gate-base-"));
  const cleanup = () => rmSync(dir, { recursive: true, force: true });
  try {
    materialize({ cwd, commit: base, prefixes: gatePrefixes(cwd, base), dir });
    if (!existsSync(join(dir, "tests", "tools", "gate", "verify.mjs"))) throw new GateError(NO_TOOLING, EXIT.ownerOnly);
    const [{ verify }, { describeCommit }] = await Promise.all([importFrom(dir, "verify.mjs"), importFrom(dir, "fingerprint.mjs")]);
    return { dir, verify, describeCommit, cleanup };
  } catch (error) {
    cleanup();
    throw error;
  }
}
