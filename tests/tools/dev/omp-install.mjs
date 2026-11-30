import { spawnSync } from "node:child_process";
import { cpSync, existsSync, lstatSync, mkdirSync, readFileSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { PS_CANDIDATES, UNKNOWN_CLIENT, clientAncestor, findOnPath, firstRecordPs } from "../gate/client-ancestor.mjs";
import { guarded, runMain } from "../gate/cli.mjs";
import { EXIT, GateError } from "../gate/errors.mjs";
import { accountHome, repoStateDir } from "../gate/state.mjs";

export const DEV_COMMAND = "npm run dev:omp";
const USAGE = "usage: node tests/tools/dev/omp-install.mjs [--remove] [--dry-run]";
const SENTINEL = ".calmer.configured";
const NOT_SET_UP = "Calmer is not set up on this machine yet, and it does not write its home file from inside an agent: run npm run dev:calmer -- init in your own terminal once.";
const OURS = { marketplace: "calmer", plugin: "calmer", id: "calmer@calmer" };
const V1 = { marketplace: "gdm", plugin: "github-dev-methodology", id: "github-dev-methodology@gdm" };
const STATE_FILES = ["marketplaces.json", join("plugins", "installed_plugins.json"), join("plugins", "omp-plugins.lock.json")];
const CREDENTIAL_NAME = /^\.env(\..+)?$|^\.npmrc$|^(auth|credentials?|secrets?|tokens?)(\.[a-z0-9]+)?$|\.(db|db-shm|db-wal|sqlite|key|pem|p12|pfx)$/i;
const COMMIT_LINE = /^[0-9a-f]{40}$/;
const OMP_TIMEOUT_MS = 60_000;
const RESTART = "Restart your OMP session now so that the plugin loads: a session that is already running keeps the plugins it started with.";

function refuse(reason, command) {
  throw new GateError(`dev:omp refuses to run: ${reason}. Run it in your own terminal: ${command}`, EXIT.ownerOnly);
}

function ensureOwnerTerminal({ deps, command }) {
  const ps = "ps" in deps ? deps.ps : firstRecordPs();
  if (ps === null) throw new GateError(`ps was not found at ${PS_CANDIDATES.join(" or ")}: a client cannot be ruled out`);
  const client = (deps.ancestor ?? clientAncestor)({ ps });
  if (client === UNKNOWN_CLIENT) refuse("the process ancestry could not be read, so a client cannot be ruled out", command);
  if (client !== null) refuse(`it runs under ${client}`, command);
  if (!(deps.stdinIsTTY ?? process.stdin.isTTY === true)) refuse("standard input is not a terminal", command);
}

function parseOptions(argv) {
  if (new Set(argv).size !== argv.length || !argv.every((word) => word === "--remove" || word === "--dry-run")) return null;
  return { remove: argv.includes("--remove"), dryRun: argv.includes("--dry-run") };
}

export function ompRoot(env) {
  const name = (env.OMP_PROFILE !== undefined ? env.OMP_PROFILE : env.PI_PROFILE)?.trim();
  const profile = name === undefined || name === "" || name === "default" ? [] : ["profiles", name];
  const base = join(env.HOME || homedir(), env.PI_CONFIG_DIR || ".omp", ...profile);
  const agentMoved = profile.length === 0 && Boolean(env.PI_CODING_AGENT_DIR) && resolve(env.PI_CODING_AGENT_DIR) !== join(base, "agent");
  const xdg = env.XDG_DATA_HOME && !agentMoved ? join(env.XDG_DATA_HOME, "omp", ...profile) : null;
  return xdg !== null && existsSync(xdg) ? xdg : base;
}

function spawnOmp(args, { env, cwd }) {
  const omp = findOnPath("omp", env.PATH ?? "");
  if (omp === null) return { status: null, stdout: "", stderr: "omp was not found on PATH" };
  const result = spawnSync(omp, args, { env, cwd, encoding: "utf8", timeout: OMP_TIMEOUT_MS });
  if (result.status === null) return { status: null, stdout: "", stderr: result.error?.message ?? `omp ended on ${result.signal}` };
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

const firstLine = (text) => text.trim().split("\n")[0].slice(0, 200) || "no output";
const stampOf = (date) => `${date.toISOString().replace(/[-:]|\.\d{3}/g, "")}-omp`;
const commandText = (args) => `omp ${args.join(" ")}`;

function real(path) {
  try {
    return realpathSync(path);
  } catch {
    return resolve(path);
  }
}

function packedCommit(boot) {
  const file = join(boot, "COMMIT");
  const commit = existsSync(file) ? readFileSync(file, "utf8").trim() : "";
  if (!COMMIT_LINE.test(commit)) throw new GateError(`dev:omp needs the packed copy: ${file} is missing or does not hold a 40-character commit. Run npm run dev:bootstrap in your own terminal first`);
  return commit;
}

function readRegistry(root) {
  const file = join(root, "marketplaces.json");
  if (!existsSync(file)) return [];
  try {
    return JSON.parse(readFileSync(file, "utf8")).marketplaces.map(({ name, sourceUri, catalogPath }) => ({ name, sourceUri, catalogPath }));
  } catch {
    throw new GateError(`${file} is not the JSON that OMP writes`);
  }
}

function readState({ root, run }) {
  const listing = run(["plugin", "list", "--json"]);
  if (listing.status !== 0) throw new GateError(`omp plugin list --json failed: ${firstLine(listing.stderr || listing.stdout)}`);
  let groups;
  try {
    groups = JSON.parse(listing.stdout).marketplace.filter(({ scope }) => scope === "user");
  } catch {
    throw new GateError("omp plugin list --json did not print the JSON that was expected");
  }
  return { installed: new Map(groups.map(({ id, entries }) => [id, entries[0]?.installPath])), marketplaces: readRegistry(root) };
}

function snapshotSources({ root, state }) {
  const inRoot = (path, what) => {
    const rel = relative(real(root), join(real(dirname(path)), basename(path)));
    if (rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel)) throw new GateError(`OMP keeps ${what} at ${path}, outside ${root}, so the snapshots would not cover it: check PI_CONFIG_DIR, OMP_PROFILE and XDG_DATA_HOME`);
    return rel;
  };
  const sources = STATE_FILES.map((file) => ({ path: join(root, file), rel: file }));
  for (const { marketplace, plugin, id } of [OURS, V1]) {
    const catalog = state.marketplaces.find(({ name }) => name === marketplace)?.catalogPath;
    const installPath = state.installed.get(id);
    if (catalog) sources.push({ path: catalog, rel: inRoot(catalog, `the catalog of ${marketplace}`) });
    if (installPath) sources.push({ path: installPath, rel: inRoot(installPath, id) });
    sources.push({ path: join(root, "plugins", "node_modules", plugin), rel: join("plugins", "node_modules", plugin), link: true });
  }
  return sources;
}

function takeSnapshot({ root, sources, to }) {
  const skipped = [];
  const filter = (path) => {
    const credential = CREDENTIAL_NAME.test(basename(path));
    if (credential) skipped.push(path);
    return !credential;
  };
  mkdirSync(to, { recursive: true, mode: 0o700 });
  for (const { path, rel, link } of sources) {
    const stat = lstatSync(path, { throwIfNoEntry: false });
    if (stat === undefined || (link === true && !stat.isSymbolicLink())) continue;
    cpSync(path, join(to, basename(root), rel), { recursive: true, verbatimSymlinks: true, filter });
  }
  return skipped;
}

function removePlan({ ours, installed }) {
  if (!ours) return { steps: [], notes: [`marketplace ${OURS.marketplace} from the packed copy is not in OMP: nothing to remove`] };
  return { steps: [...(installed ? [["plugin", "uninstall", OURS.id]] : []), ["plugin", "marketplace", "remove", OURS.marketplace]], notes: [] };
}

function installPlan({ market, installed, state, boot }) {
  const steps = [market ? ["plugin", "marketplace", "update", OURS.marketplace] : ["plugin", "marketplace", "add", boot], installed ? ["plugin", "upgrade", OURS.id] : ["plugin", "install", OURS.id]];
  if (installed) return { steps, notes: ["v1 removal runs only at the first install: skipped"] };
  if (!state.installed.has(V1.id)) return { steps, notes: [`v1 (${V1.id}) is not installed in OMP: nothing to remove`] };
  const v1Market = state.marketplaces.find(({ name }) => name === V1.marketplace);
  steps.push(["plugin", "uninstall", V1.id], ...(v1Market === undefined ? [] : [["plugin", "marketplace", "remove", V1.marketplace]]));
  return { steps, notes: [], removesV1: true, v1Source: v1Market?.sourceUri };
}

function planFor({ remove, state, boot }) {
  const market = state.marketplaces.find(({ name }) => name === OURS.marketplace);
  const ours = market !== undefined && real(market.sourceUri) === real(boot);
  const installed = state.installed.has(OURS.id);
  if (remove) return removePlan({ ours, installed });
  if (market !== undefined && !ours) throw new GateError(`marketplace ${OURS.marketplace} comes from ${market.sourceUri}, not from the packed copy ${boot}: remove it yourself first (omp plugin uninstall ${OURS.id}, then omp plugin marketplace remove ${OURS.marketplace}) and run ${DEV_COMMAND} again`);
  return installPlan({ market, installed, state, boot });
}

function rollbackLines({ remove, plan }) {
  if (remove) return ["To install the packed copy again, in your own terminal:", `  ${DEV_COMMAND}`];
  return [
    "Rollback, to type in a terminal outside OMP:",
    `  omp plugin uninstall ${OURS.id}`,
    `  omp plugin marketplace remove ${OURS.marketplace}`,
    "or, in the Calmer repository and in a terminal outside OMP, to switch the checks off for an hour:",
    "  npm run dev:calmer -- config guard off",
    "  npm run dev:calmer -- secrets off",
    ...(plan.v1Source === undefined ? [] : ["To bring v1 back in OMP:", `  omp plugin marketplace add ${plan.v1Source}`, `  omp plugin install ${V1.id}`]),
  ];
}

function effectProblem({ remove, plan, state }) {
  const wanted = [[OURS.id, !remove], ...(plan.removesV1 ? [[V1.id, false]] : [])];
  const wrong = wanted.filter(([id, present]) => state.installed.has(id) !== present).map(([id, present]) => `${id} ${present ? "missing" : "still installed"}`);
  return wrong.length === 0 ? null : `omp plugin list --json shows ${wrong.join(", ")}`;
}

function report(io, skipped) {
  for (const path of skipped) io.out(`left out of the snapshot (credential file name): ${path}\n`);
}

function runSteps({ plan, run, io, failure }) {
  for (const args of plan.steps) {
    io.out(`$ ${commandText(args)}\n`);
    const result = run(args);
    if (result.status !== 0) throw new GateError(failure(`${commandText(args)} ended with exit ${result.status ?? "none"}: ${firstLine(result.stderr || result.stdout)}`));
    io.out(result.stdout.replace(/^(?=.)/gm, "  "));
  }
}

async function execute(argv, io, deps = {}) {
  const options = parseOptions(argv);
  if (options === null) {
    io.err(`${USAGE}\n`);
    return EXIT.usage;
  }
  ensureOwnerTerminal({ deps, command: argv.length === 0 ? DEV_COMMAND : `${DEV_COMMAND} -- ${argv.join(" ")}` });
  const account = accountHome(io.env);
  if (!options.remove && !existsSync(join(account, SENTINEL))) throw new GateError(NOT_SET_UP, EXIT.ownerOnly);
  const boot = join(repoStateDir(io.cwd, account), "bootstrap");
  const commit = options.remove ? null : packedCommit(boot);
  const root = deps.ompRoot ?? ompRoot(io.env);
  const run = (args) => (deps.omp ?? spawnOmp)(args, { env: io.env, cwd: io.cwd });
  const state = readState({ root, run });
  const plan = planFor({ remove: options.remove, state, boot });
  if (plan.steps.length === 0) {
    for (const note of plan.notes) io.out(`${note}\n`);
    return EXIT.ok;
  }
  const dir = join(dirname(boot), "snapshots", stampOf((deps.now ?? (() => new Date()))()));
  if (existsSync(dir)) throw new GateError(`${dir} exists already: run it again in a second`);
  report(io, takeSnapshot({ root, sources: snapshotSources({ root, state }), to: join(dir, "before") }));
  io.out(`${commit === null ? "" : `packed copy: ${boot} (commit ${commit})\n`}OMP state: ${root}\nsnapshots: ${dir}\n${plan.notes.map((note) => `${note}\n`).join("")}`);
  io.out(`Commands:\n${plan.steps.map((args) => `  ${commandText(args)}\n`).join("")}${rollbackLines({ remove: options.remove, plan }).join("\n")}\n`);
  if (options.dryRun) {
    io.out("dry run: nothing was installed or removed\n");
    return EXIT.ok;
  }
  const failure = (what) => [`dev:omp stopped: ${what}`, `The before snapshot is kept in ${join(dir, "before")}.`, ...rollbackLines({ remove: options.remove, plan })].join("\n");
  runSteps({ plan, run, io, failure });
  const after = readState({ root, run });
  report(io, takeSnapshot({ root, sources: snapshotSources({ root, state: after }), to: join(dir, "after") }));
  const problem = effectProblem({ remove: options.remove, plan, state: after });
  if (problem !== null) throw new GateError(failure(problem));
  io.out(`after snapshot: ${join(dir, "after")}\n${options.remove ? "Restart your OMP session so that the removal takes effect." : RESTART}\n${rollbackLines({ remove: options.remove, plan }).join("\n")}\n`);
  return EXIT.ok;
}

export const main = (argv, io, deps) => guarded(io, () => execute(argv, io, deps));

await runMain(import.meta.url, main);
