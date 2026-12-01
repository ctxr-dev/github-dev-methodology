import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { REPO_ROOT } from "./tmp.mjs";

const WORKFLOWS = join(REPO_ROOT, ".github", "workflows");

export const workflowText = (name) => readFileSync(join(WORKFLOWS, name), "utf8");
export const workflowNames = () => readdirSync(WORKFLOWS).sort();

function describeStep(lines) {
  const step = { name: null, uses: null, run: null, with: {} };
  for (let index = 0; index < lines.length; index += 1) {
    const key = /^([a-z-]+):\s*(.*)$/.exec(lines[index]);
    if (!key) continue;
    const [, name, value] = key;
    if (name === "name" || name === "uses") step[name] = value;
    else if (name === "run" && value === "|") {
      const body = [];
      while (lines[index + 1]?.startsWith("  ")) body.push(lines[++index].slice(2));
      step.run = body.join("\n");
    } else if (name === "run") step.run = value;
    else if (name === "with") {
      while (/^ {2}\S/.test(lines[index + 1] ?? "")) {
        const [, option, setting] = /^ {2}([a-z-]+):\s*(.*)$/.exec(lines[++index]);
        step.with[option] = setting;
      }
    }
  }
  return step;
}

export function parseSteps(text) {
  const lines = text.split("\n");
  const steps = [];
  for (const line of lines.slice(lines.findIndex((entry) => /^ {4}steps:\s*$/.test(entry)) + 1)) {
    if (/^ {6}- /.test(line)) steps.push([line.slice(8)]);
    else if (steps.length > 0 && /^ {8}/.test(line)) steps.at(-1).push(line.slice(8));
    else if (line.trim() !== "") break;
  }
  return steps.map(describeStep);
}

export const stepNamed = (text, name) => {
  const step = parseSteps(text).find((candidate) => candidate.name === name);
  if (!step) throw new Error(`no step named "${name}"`);
  return step;
};

export function runScript(script, { cwd, env = {} }) {
  const result = spawnSync("bash", ["-e", "-c", script], { cwd, env: { PATH: process.env.PATH, ...env }, encoding: "utf8" });
  return { code: result.status, out: result.stdout, err: result.stderr };
}
