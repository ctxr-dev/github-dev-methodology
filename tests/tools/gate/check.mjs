import { readFileSync } from "node:fs";
import { join } from "node:path";
import { bootstrapProblems } from "../dev/bootstrap.mjs";
import { guarded, runMain } from "./cli.mjs";
import { EXIT, GateError } from "./errors.mjs";
import { exportCommit } from "./export.mjs";
import { repoRoot, resolveCommit } from "./git.mjs";
import { readRecord, refuseDirtyTree, refuseInsideTest, refuseRunner, writeSection } from "./record.mjs";
import { accountHome, repoStateDir } from "./state.mjs";
import { SCRIPT_STEPS, runPluginStep, runScriptStep, tailOf } from "./steps.mjs";
import { UNAVAILABLE_PREFIX, verify } from "./verify.mjs";

const USAGE = "usage: npm run check";

export function defaultSteps({ dir, env }) {
  const scripts = JSON.parse(readFileSync(join(dir, "package.json"), "utf8")).scripts ?? {};
  return [
    ...SCRIPT_STEPS.map((step) => () => runScriptStep({ step, dir, env, scripts })),
    () => runPluginStep({ dir, env }),
  ];
}

function describeEntry({ name, notRun, absent, total, failed, skipped }) {
  if (notRun?.startsWith(UNAVAILABLE_PREFIX)) return `${name}: unavailable (${notRun.slice(UNAVAILABLE_PREFIX.length)})`;
  if (notRun !== undefined) return `${name}: not run (${notRun})`;
  if (absent !== undefined) return `${name}: absent (${absent})`;
  return `${name}: ${total} run, ${failed} failed, ${skipped} skipped`;
}

function report(io, { entry, output }) {
  io.out(`${describeEntry(entry)}\n`);
  if (entry.failed > 0 && output !== "") io.err(`${tailOf(output)}\n`);
}

function refuseFailingBootstrap(problems) {
  if (problems.length === 0) return;
  throw new GateError(`bootstrap:check fails, so check does not start:\n${problems.map((line) => `  ${line}`).join("\n")}`);
}

async function execute(argv, io, { steps = defaultSteps, bootstrapCheck = bootstrapProblems } = {}) {
  if (argv.length > 0) {
    io.err(`${USAGE}\n`);
    return EXIT.usage;
  }
  refuseRunner(io.env);
  refuseInsideTest(io.env);
  const cwd = repoRoot(io.cwd);
  refuseDirtyTree(cwd);
  refuseFailingBootstrap(bootstrapCheck({ cwd, env: io.env }));
  const commit = resolveCommit(cwd, "HEAD");
  const state = repoStateDir(cwd, accountHome(io.env));
  const { dir, cleanup } = exportCommit({ cwd, commit });
  try {
    const results = steps({ dir, env: { ...io.env, GATE_STATE_DIR: state } }).map((run) => {
      const result = run();
      report(io, result);
      return result;
    });
    const entries = results.map((result) => result.entry);
    const { path, fingerprint, gateDigest } = writeSection({ cwd, commit, state, section: "check", entries, env: io.env });
    const { ok, problems } = verify({ record: readRecord(state, fingerprint), fingerprint, gateDigest });
    io.out(`record: ${path}\n`);
    if (!ok) io.err(`the record does not verify:\n${problems.map((line) => `  ${line}`).join("\n")}\n`);
    return ok ? EXIT.ok : EXIT.failed;
  } finally {
    cleanup();
  }
}

export const main = (argv, io, deps) => guarded(io, () => execute(argv, io, deps));

await runMain(import.meta.url, main);
