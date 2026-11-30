import { existsSync } from "node:fs";
import { join } from "node:path";
import { ambientEnv, binaryVersionFailures, readPin, run } from "../regen.mjs";

export const name = "validate";

const ARGUMENTS = ["validate", "--all", "--strict", "--json"];
const COMMAND = `openspec ${ARGUMENTS.join(" ")}`;
const OUTPUT_TAIL_LINES = 40;

const tail = (text) => text.trimEnd().split("\n").slice(-OUTPUT_TAIL_LINES).join("\n");

function readReport(text) {
  try {
    const report = JSON.parse(text);
    return Array.isArray(report?.items) ? report : undefined;
  } catch {
    return undefined;
  }
}

function invalidLines(items) {
  return items.filter((item) => !item.valid).flatMap((item) => {
    const issues = item.issues?.length > 0 ? item.issues : [{ level: "ERROR", path: "", message: "invalid" }];
    return issues.map((issue) => `${item.type}/${item.id}: [${issue.level}] ${issue.path}: ${issue.message}`);
  });
}

export async function check({ root, openspecBin }) {
  if (!existsSync(join(root, "openspec", "pin.json"))) return ["openspec/pin.json is missing"];
  const pin = readPin(root);
  const versionFailures = binaryVersionFailures(openspecBin, "openspec", pin.openspec);
  if (versionFailures.length > 0) return versionFailures;
  const result = run(openspecBin, ARGUMENTS, { cwd: root, env: ambientEnv() });
  const report = readReport(result.stdout);
  if (report === undefined) return [`${COMMAND} printed no readable report (exit ${result.status})\n${tail(result.output)}`];
  const invalid = invalidLines(report.items);
  if (result.status !== 0 || invalid.length > 0) {
    const shown = invalid.length > 0 ? invalid.slice(0, OUTPUT_TAIL_LINES).join("\n") : tail(result.output);
    return [`${COMMAND} failed (exit ${result.status})\n${shown}`];
  }
  return report.items.length > 0 ? [] : [`${COMMAND} validated no item: openspec/ holds no change and no spec`];
}
