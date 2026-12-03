import { availableParallelism } from "node:os";
import { Worker } from "node:worker_threads";

export const SLOW_MS = 200;
export const INPUT_CHARS = 4096;
export const RECALL_FLOORS = Object.freeze({ block: 0.85, mask: 0.96 });
export const MAX_FALSE_PER_MB = 3;
const START_GRACE_MS = 400;

const repeat = (unit) => unit.repeat(Math.ceil(INPUT_CHARS / unit.length)).slice(0, INPUT_CHARS);
export const SWEEP_INPUTS = Object.freeze([
  repeat("a"),
  `${"a".repeat(INPUT_CHARS - 1)}!`,
  repeat("0123456789abcdef"),
  repeat(" "),
  repeat("a-"),
  repeat("key = value_123; "),
  repeat("A1b2C3d4"),
  `${"a".repeat(2047)}!${"a".repeat(2048)}`,
]);

const WORKER = `
const { parentPort, workerData } = require("node:worker_threads");
const regex = new RegExp(workerData.source, workerData.flags + "g");
for (const input of workerData.inputs) {
  const started = performance.now();
  Array.from(input.matchAll(regex));
  parentPort.postMessage(performance.now() - started);
}
parentPort.postMessage("done");
`;

const textOf = (example) => (Array.isArray(example) ? example.join("") : example);

export function stressInputs(examples) {
  const inputs = [];
  for (const example of examples) {
    const text = textOf(example);
    const middle = text.length >> 1;
    for (const piece of [text, text.slice(0, middle), text.slice(middle), text.slice(0, (text.length * 3) >> 2)]) {
      if (piece !== "") inputs.push(piece, repeat(`${piece}\n`));
    }
  }
  return inputs;
}

export function timeRegex({ regex, flags, examples = [] }, { limitMs = SLOW_MS, inputs = SWEEP_INPUTS } = {}) {
  return new Promise((resolve) => {
    const worker = new Worker(WORKER, { eval: true, workerData: { source: regex, flags, inputs: [...inputs, ...stressInputs(examples)] } });
    let worst = 0;
    let timer = null;
    const finish = (slow) => {
      clearTimeout(timer);
      worker.terminate();
      resolve({ slow, ms: Math.round(worst) });
    };
    const arm = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        worst = Math.max(worst, limitMs + START_GRACE_MS);
        finish(true);
      }, limitMs + START_GRACE_MS);
    };
    arm();
    worker.on("message", (value) => {
      if (value === "done") return finish(false);
      worst = Math.max(worst, value);
      if (value > limitMs) return finish(true);
      return arm();
    });
    worker.on("error", () => finish(true));
  });
}

export async function sweepRules(rules, { time = timeRegex, concurrency = Math.max(1, Math.min(4, availableParallelism() - 1)) } = {}) {
  const verdicts = new Array(rules.length);
  let next = 0;
  const lane = async () => {
    for (let index = next++; index < rules.length; index = next++) verdicts[index] = await time(rules[index]);
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, rules.length) }, lane));
  const kept = [];
  const slow = [];
  rules.forEach((rule, index) => (verdicts[index].slow ? slow.push({ id: rule.id, ms: verdicts[index].ms }) : kept.push(rule)));
  return { kept, slow };
}

const found = (entry, hits) => hits.some((hit) => Math.min(hit.end, entry.end) - Math.max(hit.start, entry.start) >= (entry.end - entry.start) / 2);

export async function recallOf(scan, entries) {
  const rate = async (profile) => {
    let detected = 0;
    for (const entry of entries) if (found(entry, (await scan(entry.text, { profile })).hits)) detected += 1;
    return entries.length === 0 ? 0 : detected / entries.length;
  };
  return { block: await rate("block"), mask: await rate("mask") };
}

export function recallProblems(rates, floors = RECALL_FLOORS) {
  return Object.keys(floors)
    .filter((profile) => !(rates[profile] >= floors[profile]))
    .map((profile) => `${profile} recall is ${Number(rates[profile]).toFixed(3)}, below the floor ${floors[profile]}`);
}

export async function falsePerMegabyte(scan, texts) {
  let bytes = 0;
  let hitsCount = 0;
  for (const text of texts) {
    bytes += text.length;
    const { hits } = await scan(text, { profile: "block" });
    hitsCount += hits.filter((hit) => !text.slice(hit.start, hit.end).includes("SEED")).length;
  }
  return { bytes, hits: hitsCount, perMb: bytes === 0 ? 0 : hitsCount / (bytes / 1_000_000) };
}

const SELF_SCAN_PROFILES = ["block", "mask"];

async function hitsOf(scan, text, profile) {
  const result = await scan(text, { profile });
  if (result.complete === false) throw new Error("the self-scan did not finish within its budget");
  return result.hits;
}

async function matchedAlone(scan, part) {
  for (const profile of SELF_SCAN_PROFILES) {
    if ((await hitsOf(scan, part, profile)).length > 0) return true;
  }
  return false;
}

export async function selfHitIds(scan, shardTexts) {
  const ids = new Set();
  for (const text of shardTexts) {
    const lines = text.split("\n");
    for (const profile of SELF_SCAN_PROFILES) {
      for (const hit of await hitsOf(scan, text, profile)) ids.add(JSON.parse(lines[hit.line - 1]).id);
    }
    for (const line of lines.filter((entry) => entry !== "")) {
      const rule = JSON.parse(line);
      if (ids.has(rule.id)) continue;
      for (const part of rule.examples.flat()) {
        if (await matchedAlone(scan, part)) {
          ids.add(rule.id);
          break;
        }
      }
    }
  }
  return [...ids].sort();
}
