import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { dockerArgs, imageRef } from "./check-outside.mjs";
import { guarded, runMain } from "./cli.mjs";
import { EXIT, GateError } from "./errors.mjs";
import { exportCommit } from "./export.mjs";
import { git, repoRoot, resolveCommit } from "./git.mjs";
import { packRoot } from "./matrix-pack.mjs";
import { readRecord, refuseDirtyTree, refuseInsideTest, refuseRunner, writeSection } from "./record.mjs";
import { accountHome, repoStateDir } from "./state.mjs";
import { sectionProblems } from "./verify.mjs";

const defaults = JSON.parse(readFileSync(new URL("./images.json", import.meta.url), "utf8"));
const USAGE = "usage: npm run check:matrix";
const LEG_SCRIPT = join("tests", "tools", "gate", "matrix-leg.mjs");
const NATIVE_LEG = "macos";
const TARBALL_ENTRY = "tarball";
const GUARD_ENTRY = "skills-exclusion";
const MAX_BUFFER = 256 * 1024 * 1024;
const PROBE_MS = 60_000;
const NAMED_USER = /^[a-z_][a-z0-9_-]*$/i;

const firstLine = (text) => String(text ?? "").split("\n").find((line) => line.trim() !== "")?.trim();
const digestOf = (ref) => ref.slice(ref.indexOf("@") + 1);
const sum = (steps, key) => steps.reduce((total, step) => total + (step[key] ?? 0), 0);
const describe = ({ name, notRun, total, failed, skipped, excused = [] }) =>
  (notRun === undefined ? `${name}: ${total} run, ${failed} failed, ${skipped} skipped${excused.length === 0 ? "" : `, ${excused.length} excused`}` : `${name}: not run (${notRun})`);

export function legEntry({ name, image, report }) {
  const head = image === undefined ? { name } : { name, image };
  const steps = report.steps ?? [];
  const reasons = [
    ...(report.problems ?? []),
    ...steps.filter((step) => step.notRun !== undefined).map((step) => `${step.name}: not run (${step.notRun})`),
  ];
  if (reasons.length > 0) return { ...head, notRun: reasons.join("; ") };
  const excused = steps.flatMap((step) => step.excused ?? []);
  return {
    ...head, node: report.node, arch: report.arch, total: sum(steps, "total"), failed: sum(steps, "failed"), skipped: sum(steps, "skipped"),
    ...(excused.length === 0 ? {} : { excused }),
  };
}

function parseReport(stdout) {
  const line = String(stdout ?? "").split("\n").reverse().find((text) => text.trim().startsWith("{"));
  try {
    return line === undefined ? null : JSON.parse(line);
  } catch {
    return null;
  }
}

function reportEntry({ name, image, result, what }) {
  const head = image === undefined ? { name } : { name, image };
  if (result.error) return { ...head, notRun: `${what} could not run: ${result.error.message}` };
  const report = parseReport(result.stdout);
  if (report === null) return { ...head, notRun: `the ${what} printed no report, exit ${result.status}` };
  return legEntry({ name, image, report });
}

function refuseBadConfig(config) {
  const user = String(config.user ?? "");
  if (user === "root" || !NAMED_USER.test(user)) throw new GateError(`the container user must be a named non-root user, not "${user}"`);
  for (const key of Object.keys(config.images)) imageRef(key, config.images);
}

function dockerProblem(spawn) {
  const result = spawn("docker", ["info", "--format", "{{.ServerVersion}}"], { encoding: "utf8", timeout: PROBE_MS });
  if (result.error) return `docker is not reachable: ${result.error.message}`;
  return result.status === 0 ? null : `docker is not reachable: ${firstLine(result.stderr) ?? `exit ${result.status}`}`;
}

function nativeEntry({ spawn, dir, env, home, state, account }) {
  const legEnv = { ...env, HOME: home, GATE_ACCOUNT_HOME: account, GATE_STATE_DIR: state };
  const result = spawn(process.execPath, [join(dir, LEG_SCRIPT)], { cwd: dir, env: legEnv, encoding: "utf8", maxBuffer: MAX_BUFFER, stdio: ["ignore", "pipe", "inherit"] });
  return reportEntry({ name: NATIVE_LEG, result, what: "leg" });
}

function containerEntry({ spawn, name, ref, archive, config }) {
  const { limits } = config;
  const script = `mkdir work && tar -x -f - -C work && cd work && node ${LEG_SCRIPT} --packed --test-concurrency ${limits.testConcurrency}`;
  const args = dockerArgs({ image: ref, platform: config.platform, user: config.user, limits, script });
  const result = spawn("docker", args, { input: archive, encoding: "utf8", maxBuffer: MAX_BUFFER, stdio: ["pipe", "pipe", "inherit"] });
  return reportEntry({ name, image: digestOf(ref), result, what: "container" });
}

function tarballEntry({ pack, dir, env }) {
  try {
    const packed = pack({ dir, env });
    packed.cleanup();
    return { name: TARBALL_ENTRY, total: packed.files.length, failed: 0, skipped: 0, files: packed.files };
  } catch (error) {
    return { name: TARBALL_ENTRY, notRun: error.message };
  }
}

function guardEntry({ spawn, dir, env }) {
  const cli = join(dir, "tests", "tools", "openspec", "cli.mjs");
  const result = spawn(process.execPath, [cli, "guard", GUARD_ENTRY], { cwd: dir, env, stdio: ["ignore", "inherit", "inherit"] });
  if (result.error) return { name: GUARD_ENTRY, notRun: `node could not run: ${result.error.message}` };
  return { name: GUARD_ENTRY, total: 1, failed: result.status === 0 ? 0 : 1, skipped: 0 };
}

function collect({ spawn, pack, config, dir, archive, env, state, account, emit }) {
  const home = mkdtempSync(join(tmpdir(), "matrix-home-"));
  try {
    emit(nativeEntry({ spawn, dir, env, home, state, account }));
    const unreachable = dockerProblem(spawn);
    for (const [name, ref] of Object.entries(config.images)) {
      emit(unreachable === null ? containerEntry({ spawn, name, ref, archive, config }) : { name, image: digestOf(ref), notRun: unreachable });
    }
    emit(tarballEntry({ pack, dir, env: { ...env, HOME: home } }));
    emit(guardEntry({ spawn, dir, env }));
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}

async function execute(argv, io, { spawn = spawnSync, images = defaults, pack = packRoot } = {}) {
  if (argv.length > 0) {
    io.err(`${USAGE}\n`);
    return EXIT.usage;
  }
  refuseRunner(io.env);
  refuseInsideTest(io.env);
  refuseBadConfig(images);
  const cwd = repoRoot(io.cwd);
  refuseDirtyTree(cwd);
  const commit = resolveCommit(cwd, "HEAD");
  const account = accountHome(io.env);
  const state = repoStateDir(cwd, account);
  const archive = git(cwd, ["archive", "--format=tar", commit], { encoding: "buffer" }).stdout;
  const { dir, cleanup } = exportCommit({ cwd, commit });
  const entries = [];
  try {
    const emit = (entry) => {
      entries.push(entry);
      io.out(`${describe(entry)}\n`);
    };
    collect({ spawn, pack, config: images, dir, archive, env: io.env, state, account, emit });
  } finally {
    cleanup();
  }
  const { path, fingerprint } = writeSection({ cwd, commit, state, section: "matrix", entries, env: io.env });
  const problems = sectionProblems(readRecord(state, fingerprint), "matrix", false);
  io.out(`record: ${path}\n`);
  if (problems.length > 0) io.err(`the matrix does not verify:\n${problems.map((line) => `  ${line}`).join("\n")}\n`);
  return problems.length === 0 ? EXIT.ok : EXIT.failed;
}

export const main = (argv, io, deps) => guarded(io, () => execute(argv, io, deps));

await runMain(import.meta.url, main);
