import { compareVersions, parseVersion } from "./version.mjs";

export function readPath(value, path) {
  return path.split(".").reduce((node, key) => (node === null || node === undefined ? undefined : node[key]), value);
}

const fail = (code, text) => ({ code, text });

function checkExit(expect, result) {
  return expect.exit !== undefined && result.exit !== expect.exit ? [fail("exit", `exit ${result.exit}, expected ${expect.exit}`)] : [];
}

function checkTokens(expect, text) {
  const missing = (expect.has ?? []).filter((token) => !text.includes(token)).map((token) => fail("missing", `missing "${token}"`));
  const found = (expect.hasNot ?? []).filter((token) => text.includes(token)).map((token) => fail("found", `found "${token}"`));
  return [...missing, ...found];
}

export function checkBody(expect, body) {
  const wrong = Object.entries(expect.json ?? {})
    .filter(([path, want]) => (want === "*" ? readPath(body, path) === undefined : readPath(body, path) !== want))
    .map(([path]) => fail("shape", `${path} differs`));
  const stale = (expect.absent ?? []).filter((path) => readPath(body, path) !== undefined).map((path) => fail("shape", `${path} still present`));
  const lost = (expect.includes ?? []).filter((item) => !Array.isArray(body) || !body.includes(item)).map((item) => fail("shape", `${item} not listed`));
  return [...wrong, ...stale, ...lost];
}

function checkJson(expect, stdout) {
  if (expect.json === undefined && expect.absent === undefined && expect.includes === undefined) return [];
  try {
    return checkBody(expect, JSON.parse(stdout));
  } catch {
    return [fail("shape", "output is not JSON")];
  }
}

function checkVersion(expect, text) {
  if (expect.version === undefined) return [];
  const version = parseVersion(text, expect.version.parse);
  if (version === null) return [fail("format", "version text not recognised")];
  if (expect.version.min !== undefined && compareVersions(version, expect.version.min) < 0) return [fail("floor", `version ${version} is below ${expect.version.min}`)];
  if (expect.version.max !== undefined && compareVersions(version, expect.version.max) > 0) return [fail("untested", `version ${version} is newer than ${expect.version.max}`)];
  return [];
}

export function evaluate(expect, result) {
  const text = `${result.stdout}${result.stderr}`;
  return [...checkExit(expect, result), ...checkTokens(expect, text), ...checkJson(expect, result.stdout), ...checkVersion(expect, text)];
}

export const describeFailures = (failures) => failures.map((failure) => failure.text).join("; ");
export const onlyTooOld = (failures) => failures.length > 0 && failures.every((failure) => failure.code === "floor");
export const onlyUntested = (failures) => failures.length > 0 && failures.every((failure) => failure.code === "untested");
