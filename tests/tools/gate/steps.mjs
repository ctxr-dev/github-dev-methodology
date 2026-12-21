import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { GateError } from "./errors.mjs";
import { accountHome } from "./state.mjs";
import { UNAVAILABLE_PREFIX } from "./verify.mjs";

const MAX_BUFFER = 256 * 1024 * 1024;
const TAIL_LINES = 40;

export const SCRIPT_STEPS = [
  { name: "unit", script: "test", report: "junit", required: true, isolatedHome: true },
  { name: "e2e", script: "e2e", report: "junit", required: false, isolatedHome: true },
  { name: "openspec", script: "openspec:check", report: "json", required: true, isolatedHome: true },
  { name: "mutate", script: "mutate", report: "json", required: false, isolatedHome: true },
  { name: "e2e:clients", script: "e2e:clients", report: "exit", required: true },
  { name: "e2e:live", script: "e2e:live", report: "exit", required: true },
];

export function countJunit(xml) {
  const count = (tag) => (xml.match(new RegExp(`<${tag}[\\s>/]`, "g")) ?? []).length;
  return { total: count("testcase"), failed: count("failure") + count("error"), skipped: count("skipped") };
}

function readJsonCounts(name, path) {
  const { total, failed, skipped } = JSON.parse(readFileSync(path, "utf8"));
  if (![total, failed, skipped].every(Number.isInteger)) {
    throw new GateError(`the report of ${name} must hold integer counts for total, failed and skipped`);
  }
  return { total, failed, skipped };
}

function readCounts(step, path) {
  return step.report === "junit" ? countJunit(readFileSync(path, "utf8")) : readJsonCounts(step.name, path);
}

const withReason = (output, reason) => `${output}${output === "" || output.endsWith("\n") ? "" : "\n"}${reason}\n`;

const withoutTestContext = (env) => Object.fromEntries(Object.entries(env).filter(([key]) => key !== "NODE_TEST_CONTEXT"));

function isolatedHomeEnv(work, env) {
  const home = join(work, "home");
  mkdirSync(home);
  return { HOME: home, XDG_CONFIG_HOME: join(home, ".config"), GIT_CONFIG_GLOBAL: join(home, ".gitconfig"), GATE_ACCOUNT_HOME: accountHome(env) };
}

export const tailOf = (output) => output.split("\n").slice(-TAIL_LINES).join("\n");

const NOT_READY_EXIT = 3;
const REASON_LIMIT = 200;

const firstLine = (output) => output.split("\n").find((line) => line.trim() !== "")?.trim().slice(0, REASON_LIMIT);

function exitEntry({ name }, status, output) {
  if (status === 0) return { name, total: 1, failed: 0, skipped: 0 };
  if (status === NOT_READY_EXIT) return { name, notRun: `${UNAVAILABLE_PREFIX}${firstLine(output) ?? "exit 3 with no output"}` };
  return { name, total: 1, failed: 1, skipped: 0 };
}

export function runScriptStep({ step, dir, env, scripts }) {
  if (scripts[step.script] === undefined) {
    const reason = `no ${step.script} script in package.json`;
    return { entry: step.required ? { name: step.name, notRun: reason } : { name: step.name, absent: reason }, output: "" };
  }
  const work = mkdtempSync(join(tmpdir(), "gate-step-"));
  const reportPath = join(work, step.report === "junit" ? "report.xml" : "report.json");
  try {
    const stepEnv = { ...withoutTestContext(env), GATE_REPORT: reportPath, ...(step.isolatedHome ? isolatedHomeEnv(work, env) : {}) };
    if (step.report === "junit") {
      const reporter = ["--test-reporter=junit", `--test-reporter-destination=${reportPath}`];
      stepEnv.NODE_OPTIONS = [env.NODE_OPTIONS, ...reporter].filter(Boolean).join(" ");
    }
    const npmArgs = ["run", step.script, "--silent", ...(step.args === undefined ? [] : ["--", ...step.args])];
    const result = spawnSync("npm", npmArgs, { cwd: dir, env: stepEnv, encoding: "utf8", maxBuffer: MAX_BUFFER });
    if (result.error) return { entry: { name: step.name, notRun: `npm could not run: ${result.error.message}` }, output: "" };
    const output = `${result.stdout}${result.stderr}`;
    if (step.report === "exit") return { entry: exitEntry(step, result.status, output), output };
    if (!existsSync(reportPath)) {
      const reason = `${step.script} wrote no ${step.report} report`;
      return { entry: { name: step.name, total: 0, failed: 1, skipped: 0 }, output: withReason(output, reason) };
    }
    const counts = readCounts(step, reportPath);
    const failed = result.status === 0 || counts.failed > 0 ? counts.failed : 1;
    return { entry: { name: step.name, ...counts, failed }, output };
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

export function pluginTargets(dir) {
  const root = join(dir, "plugins");
  const plugins = existsSync(root)
    ? readdirSync(root, { withFileTypes: true })
      .filter((item) => item.isDirectory() && existsSync(join(root, item.name, ".claude-plugin", "plugin.json")))
      .map((item) => `plugins/${item.name}`)
      .sort()
    : [];
  return existsSync(join(dir, ".claude-plugin", "marketplace.json")) ? [...plugins, "."] : plugins;
}

export function runPluginStep({ dir, env }) {
  const targets = pluginTargets(dir);
  if (targets.length === 0) return { entry: { name: "plugin", notRun: "no plugin folder to validate" }, output: "" };
  if (spawnSync("claude", ["--version"], { env, encoding: "utf8" }).error) {
    return { entry: { name: "plugin", notRun: "claude was not found" }, output: "" };
  }
  const outputs = [];
  let failed = 0;
  for (const target of targets) {
    const result = spawnSync("claude", ["plugin", "validate", "--strict", target], { cwd: dir, env, encoding: "utf8" });
    if (result.status !== 0) {
      failed += 1;
      outputs.push(`${target}: ${result.stdout}${result.stderr}`);
    }
  }
  return { entry: { name: "plugin", total: targets.length, failed, skipped: 0 }, output: outputs.join("\n") };
}
