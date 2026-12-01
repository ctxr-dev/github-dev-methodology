import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const RECORD_VERSION = 1;
export const LIMITS = "The graders catch accidental failure, not a deliberately costumed result. A count of 0 of 10 still allows a true rate near 26%. No count here is a proof.";

const DIGEST_PATHS = Object.freeze(["evals/BARS.md", "evals/cases", "evals/graders"]);

function filesUnder(root, path) {
  const full = join(root, path);
  if (!existsSync(full)) return [];
  if (statSync(full).isFile()) return [path];
  return readdirSync(full).sort().flatMap((name) => filesUnder(root, `${path}/${name}`));
}

export function digestOf(root) {
  const hash = createHash("sha256");
  for (const file of DIGEST_PATHS.flatMap((path) => filesUnder(root, path))) hash.update(`${file}\0`).update(readFileSync(join(root, file))).update("\0");
  return hash.digest("hex");
}

export const safeName = (text) => String(text).replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^[-.]+|[-.]+$/g, "");

export const recordName = ({ date, client, model }) => `${date}-${client}-${safeName(model)}.json`;

const barRow = ({ id, cell, runs, failures, maxFailures, met, upperBound }) => ({ id, cell, runs, failures, maxFailures, met, upperBound });
const controlRow = ({ id, runs, successes, minSuccesses, passed }) => ({ id, runs, successes, minSuccesses, passed });

export function buildReport({ date, client, model, version, digest, status, bars, controls, tokens, results }) {
  return {
    v: RECORD_VERSION, date, client, model, version, node: process.version, digest, status,
    bars: bars.map(barRow), controls: controls.map(controlRow), tokens,
    runs: results.map(({ run, failed = [], succeeded = null }) => ({ id: run.id, eval: run.eval, cell: run.cell, role: run.role, failed, succeeded })),
    limits: LIMITS,
  };
}

export function writeRecord({ dir, report }) {
  mkdirSync(dir, { recursive: true });
  const path = join(dir, recordName(report));
  writeFileSync(path, `${JSON.stringify(report, null, 2)}\n`);
  return path;
}

export function writeRaw({ dir, report, raws }) {
  const folder = join(dir, recordName(report).replace(/\.json$/, ""));
  mkdirSync(folder, { recursive: true });
  for (const [id, text] of raws) writeFileSync(join(folder, `${safeName(id)}.jsonl`), String(text ?? ""));
  return folder;
}
