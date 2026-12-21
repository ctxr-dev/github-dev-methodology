import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { claudeRecipe, codexRecipe, ompRecipe, writeRecipeFiles } from "./recipes.mjs";
import { startFakeModel } from "./server.mjs";
import { scripted } from "./turns.mjs";

export const MARKER = "ran-bash-smoke";
const TIMEOUT_MS = 120000;
const RECIPES = { claude: claudeRecipe, omp: ompRecipe, codex: codexRecipe };
const WIRE_ONLY = "the smoke proves the wire and the tool round trip only";
export const NOTES = Object.freeze({
  claude: `${WIRE_ONLY}: no plugin hook is loaded`,
  omp: `${WIRE_ONLY}: no extension is loaded`,
  codex: `${WIRE_ONLY}: a Codex hook fires only with the plugin hooks trusted in /hooks, and Codex skips an untrusted hook until it is trusted: the interactive CLI warns at startup and codex exec prints none`,
});
const SHELL_CALLS = [
  { names: ["Bash"], input: () => ({ command: `echo ${MARKER}`, description: "echo the marker" }) },
  { names: ["bash"], input: () => ({ command: `echo ${MARKER}` }) },
  { names: ["exec_command"], input: () => ({ cmd: `echo ${MARKER}` }) },
  { names: ["shell_command"], input: () => ({ command: `echo ${MARKER}` }) },
  { names: ["shell"], input: () => ({ command: ["bash", "-lc", `echo ${MARKER}`] }) },
];

export function shellCall(toolNames) {
  for (const candidate of SHELL_CALLS) {
    const name = candidate.names.find((entry) => toolNames.includes(entry));
    if (name !== undefined) return { name, input: candidate.input() };
  }
  return null;
}

export const shellScript = () => scripted([(context) => ({ text: "running the marker", tool: shellCall(context.toolNames) ?? undefined }), { text: "done" }]);

function runProcess(recipe) {
  return new Promise((resolve) => {
    const child = spawn(recipe.command, recipe.args, { cwd: recipe.cwd, env: recipe.env, stdio: ["ignore", "pipe", "pipe"], detached: true });
    let output = "";
    let timedOut = false;
    const keep = (chunk) => {
      output = (output + chunk).slice(-200000);
    };
    child.stdout.on("data", keep);
    child.stderr.on("data", keep);
    const timer = setTimeout(() => {
      timedOut = true;
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch {
        child.kill("SIGKILL");
      }
    }, TIMEOUT_MS);
    child.on("error", (error) => {
      clearTimeout(timer);
      resolve({ status: null, output: `${output}${error.message}`, timedOut });
    });
    child.on("close", (status) => {
      clearTimeout(timer);
      resolve({ status, output, timedOut });
    });
  });
}

const versionOf = (client) => spawnSync(client, ["--version"], { encoding: "utf8" }).stdout.trim();

export async function smokeClient(client) {
  const home = realpathSync(mkdtempSync(join(tmpdir(), `fake-model-smoke-${client}-`)));
  const project = join(home, "proj");
  mkdirSync(project, { recursive: true });
  const fake = await startFakeModel({ script: shellScript() });
  try {
    const recipe = RECIPES[client]({ home, project, baseUrl: fake.url });
    writeRecipeFiles(home, recipe);
    const run = await runProcess(recipe);
    const returned = fake.requestsContaining(MARKER).filter((entry) => entry.path.endsWith("/messages") || entry.path.endsWith("/responses"));
    return { client, version: versionOf(client), status: run.status, timedOut: run.timedOut, agentTurns: fake.agentTurns, requests: fake.requests.length, toolResultReachedModel: returned.length > 0, ok: !run.timedOut && fake.agentTurns >= 2 && returned.length > 0, tail: run.output.slice(-600) };
  } finally {
    await fake.close();
    rmSync(home, { recursive: true, force: true });
  }
}

if (process.argv[1] !== undefined && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const wanted = process.argv.slice(2);
  const clients = wanted.length > 0 ? wanted : Object.keys(RECIPES);
  let failed = 0;
  for (const client of clients) {
    const result = RECIPES[client] === undefined ? { client, ok: false, tail: "unknown client" } : await smokeClient(client);
    if (!result.ok) failed += 1;
    process.stdout.write(`${JSON.stringify({ ...result, note: NOTES[client] ?? null })}\n`);
  }
  process.exitCode = failed === 0 ? 0 : 1;
}
