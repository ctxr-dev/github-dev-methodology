import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  binaryVersionFailures, generate, generatedByOf, hasInternalFlag, profilePathOf, readPin, sha256,
} from "../regen.mjs";

export const name = "pin";

function readCommitted(root, path) {
  const full = join(root, path);
  return existsSync(full) ? readFileSync(full, "utf8") : undefined;
}

function pinnedFileFailures(root, pin) {
  const failures = [];
  for (const [path, digest] of Object.entries(pin.files)) {
    const text = readCommitted(root, path);
    if (text === undefined) {
      failures.push(`${path} is listed in pin.json and missing`);
      continue;
    }
    if (sha256(text) !== digest) failures.push(`sha256 of ${path} differs from pin.json`);
    if (path.endsWith("/SKILL.md")) failures.push(...skillFailures(path, text, pin));
  }
  return failures;
}

function skillFailures(path, text, pin) {
  const failures = [];
  const generatedBy = generatedByOf(text);
  if (generatedBy !== pin.generatedBy) {
    failures.push(`generatedBy of ${path} is ${generatedBy}, pin.json says ${pin.generatedBy}`);
  }
  if (!hasInternalFlag(text)) failures.push(`${path} has no internal: true`);
  return failures;
}

function regenFailures(root, pin, bin) {
  const failures = [];
  const { files } = generate({ bin, profile: readFileSync(profilePathOf(root), "utf8") });
  for (const [path, text] of files) {
    const committed = readCommitted(root, path);
    if (!(path in pin.files)) failures.push(`regen produces ${path} but pin.json does not list it`);
    else if (committed !== undefined && committed !== text) {
      failures.push(`regen differs from the committed file: ${path}`);
    }
  }
  for (const path of Object.keys(pin.files)) {
    if (!files.has(path)) failures.push(`pin.json lists ${path} but regen no longer produces it`);
  }
  return failures;
}

export async function check({ root, openspecBin }) {
  if (!existsSync(join(root, "openspec", "pin.json"))) return ["openspec/pin.json is missing"];
  const pin = readPin(root);
  const versionFailures = binaryVersionFailures(openspecBin, "openspec", pin.openspec);
  if (versionFailures.length > 0) return versionFailures;
  const failures = pinnedFileFailures(root, pin);
  try {
    failures.push(...regenFailures(root, pin, openspecBin));
  } catch (error) {
    failures.push(`fresh regen failed: ${error.message}`);
  }
  return failures;
}
