import { existsSync } from "node:fs";
import { join } from "node:path";
import { ambientEnv, binaryVersionFailures, readPin, run } from "../regen.mjs";

export const name = "validate";

const OUTPUT_TAIL_LINES = 40;

export async function check({ root, openspecBin }) {
  if (!existsSync(join(root, "openspec", "pin.json"))) return ["openspec/pin.json is missing"];
  const pin = readPin(root);
  const versionFailures = binaryVersionFailures(openspecBin, "openspec", pin.openspec);
  if (versionFailures.length > 0) return versionFailures;
  const result = run(openspecBin, ["validate", "--all", "--strict"], { cwd: root, env: ambientEnv() });
  if (result.status === 0) return [];
  const tail = result.output.trimEnd().split("\n").slice(-OUTPUT_TAIL_LINES).join("\n");
  return [`openspec validate --all --strict failed (exit ${result.status})\n${tail}`];
}
