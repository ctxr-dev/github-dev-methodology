import { fileURLToPath } from "node:url";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";

export const DEFAULT_BUDGET_MS = 10000;
export const BUDGET_MS_PER_MB = 2000;

const ROLE = "calmer-secrets-engine";
const UPPER_A = 65;
const UPPER_Z = 90;
const CASE_GAP = 32;
const MIB = 1024 * 1024;
const PLACEHOLDER_WORDS = ["example", "placeholder", "changeme", "change-me", "change_me", "your-", "your_", "yourtoken", "redacted", "dummy", "sample", "fake", "insert", "replace", "xxxxxx", "******"];
const PLACEHOLDER_EXACT = new Set(["password", "passwd", "secret", "token", "null", "none", "undefined", "string", "required", "default", "changeit", "empty", "true", "false", "unset"]);
const REFERENCE_START = /^(?:\$|%\(|%s|<|\{\{|@\{|\[)/;
const SEPARATOR_RUN = /^[\s'"`;,)\]}>&\\]+$/;

export function buildMatcher(patterns, { fold = false } = {}) {
  const classes = new Uint16Array(65536);
  let classCount = 1;
  const normalize = (code) => (fold && code >= UPPER_A && code <= UPPER_Z ? code + CASE_GAP : code);
  const nodes = [new Map()];
  const outputs = [[]];
  patterns.forEach((pattern, index) => {
    if (typeof pattern !== "string" || pattern.length === 0) throw new TypeError("calmer: a literal must be a non-empty string");
    let node = 0;
    for (let at = 0; at < pattern.length; at += 1) {
      const code = normalize(pattern.charCodeAt(at));
      if (classes[code] === 0) {
        classes[code] = classCount;
        classCount += 1;
      }
      const letter = classes[code];
      if (!nodes[node].has(letter)) {
        nodes.push(new Map());
        outputs.push([]);
        nodes[node].set(letter, nodes.length - 1);
      }
      node = nodes[node].get(letter);
    }
    outputs[node].push(index);
  });
  const total = nodes.length;
  const table = new Int32Array(total * classCount);
  const fail = new Int32Array(total);
  const reach = new Int32Array(total);
  const queue = [];
  for (let letter = 0; letter < classCount; letter += 1) {
    const child = nodes[0].get(letter) ?? 0;
    table[letter] = child;
    if (child !== 0) queue.push(child);
  }
  for (let head = 0; head < queue.length; head += 1) {
    const node = queue[head];
    reach[node] = outputs[node].length > 0 ? node : reach[fail[node]];
    for (let letter = 0; letter < classCount; letter += 1) {
      const child = nodes[node].get(letter);
      const through = table[fail[node] * classCount + letter];
      if (child === undefined) table[node * classCount + letter] = through;
      else {
        table[node * classCount + letter] = child;
        fail[child] = through;
        queue.push(child);
      }
    }
  }
  return {
    scan(text, onMatch) {
      let state = 0;
      for (let at = 0; at < text.length; at += 1) {
        state = table[state * classCount + classes[normalize(text.charCodeAt(at))]];
        for (let node = reach[state]; node !== 0; node = reach[fail[node]]) {
          for (const pattern of outputs[node]) onMatch(pattern, at + 1);
        }
      }
    },
  };
}

export function entropy(value) {
  const counts = new Map();
  for (const char of value) counts.set(char, (counts.get(char) ?? 0) + 1);
  let bits = 0;
  const size = [...value].length;
  for (const count of counts.values()) bits -= (count / size) * Math.log2(count / size);
  return bits;
}

const hasMix = (value) => [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((test) => test.test(value)).length >= 2;

export function isPlaceholder(value) {
  const lower = value.toLowerCase();
  if (PLACEHOLDER_EXACT.has(lower) || REFERENCE_START.test(value) || /^(.)\1{5,}$/.test(value)) return true;
  return PLACEHOLDER_WORDS.some((word) => lower.includes(word));
}

const isUnconditional = (rule) => rule.kind === "core" && !(rule.minEntropy > 0) && !(rule.minLength > 0);

const hasVendorPrefix = (rule, value) => rule.kind === "anchored" && typeof rule.prefix === "string" && value.startsWith(rule.prefix);

export function passesFilters(rule, value) {
  if (isUnconditional(rule)) return true;
  if (value.length < rule.minLength || (!hasVendorPrefix(rule, value) && isPlaceholder(value))) return false;
  if (rule.minEntropy > 0 && (entropy(value) < rule.minEntropy || !hasMix(value))) return false;
  return true;
}

function windowsFor(rule, starts, literalLength, length) {
  const merged = [];
  for (const start of starts) {
    const from = Math.max(0, start - rule.window.before);
    const to = Math.min(length, start + literalLength + rule.window.after);
    const last = merged.at(-1);
    if (last !== undefined && from <= last[1]) last[1] = Math.max(last[1], to);
    else merged.push([from, to]);
  }
  return merged;
}

export function secretSpan(match) {
  const groups = match.indices.groups ?? {};
  const named = groups.secret ?? groups.lone ?? groups.value ?? groups.refine;
  if (named !== undefined) return named;
  const [from, to] = match.indices[0];
  let reach = from;
  for (const span of match.indices.slice(1)) if (span !== undefined && span[1] > reach) reach = span[1];
  const end = reach < to && SEPARATOR_RUN.test(match[0].slice(reach - from)) ? reach : to;
  return [from, from + match[0].slice(0, end - from).trimEnd().length];
}

function runWorker() {
  const compiled = workerData.rules.map((rule) => new RegExp(rule.regex, `${rule.flags}gd`));
  parentPort.on("message", ({ id, jobs }) => {
    const found = [];
    for (const [index, offset, text] of jobs) {
      const regex = compiled[index];
      regex.lastIndex = 0;
      for (let match = regex.exec(text); match !== null; match = regex.exec(text)) {
        if (match[0].length === 0) {
          regex.lastIndex += 1;
          continue;
        }
        const secret = secretSpan(match);
        found.push([index, offset + match.index, offset + match.index + match[0].length, offset + secret[0], offset + secret[1], match.indices.groups?.lone === undefined ? 0 : 1]);
      }
    }
    parentPort.postMessage({ id, found });
  });
}

if (!isMainThread && workerData?.role === ROLE) runWorker();

export function createEngine({ rules, budgetMs = DEFAULT_BUDGET_MS }) {
  const literals = [];
  const owners = [];
  rules.forEach((rule, index) => {
    for (const literal of rule.literals) {
      literals.push(literal);
      owners.push(index);
    }
  });
  const matcher = buildMatcher(literals, { fold: true });
  const sources = rules.map((rule) => ({ regex: rule.regex, flags: rule.flags }));
  const caseless = rules.map((rule) => rule.flags.includes("i"));
  let channel = null;
  let queue = Promise.resolve();
  let sequence = 0;

  function open() {
    const worker = new Worker(fileURLToPath(import.meta.url), { workerData: { role: ROLE, rules: sources }, execArgv: [] });
    const opened = { worker, waiting: null, dead: false };
    const end = () => {
      opened.dead = true;
      opened.waiting?.(null);
    };
    worker.on("message", (message) => opened.waiting?.(message));
    worker.on("error", end);
    worker.on("exit", end);
    worker.unref();
    return opened;
  }

  async function exchange(jobs, limit) {
    try {
      if (channel === null || channel.dead) channel = open();
    } catch {
      channel = null;
      return null;
    }
    const current = channel;
    sequence += 1;
    const id = sequence;
    const answer = await new Promise((resolve) => {
      const timer = setTimeout(() => resolve(null), limit);
      current.waiting = (message) => {
        clearTimeout(timer);
        resolve(message?.id === id ? message : null);
      };
      current.worker.postMessage({ id, jobs });
    });
    current.waiting = null;
    if (answer === null) {
      current.dead = true;
      channel = null;
      current.worker.terminate();
    }
    return answer;
  }

  function candidates(text, active) {
    const starts = new Map();
    matcher.scan(text, (literal, end) => {
      const rule = owners[literal];
      if (!active(rules[rule])) return;
      const start = end - literals[literal].length;
      if (!caseless[rule] && !rules[rule].literals.some((original) => text.startsWith(original, start))) return;
      if (!starts.has(rule)) starts.set(rule, []);
      starts.get(rule).push([start, literals[literal].length]);
    });
    return starts;
  }

  function jobsOf(text, starts) {
    const jobs = [];
    for (const [index, hits] of starts) {
      let literalLength = Infinity;
      for (const hit of hits) literalLength = Math.min(literalLength, hit[1]);
      for (const [from, to] of windowsFor(rules[index], hits.map((hit) => hit[0]).sort((a, b) => a - b), literalLength, text.length)) jobs.push([index, from, text.slice(from, to)]);
    }
    return jobs;
  }

  async function run(text, active, limit) {
    const starts = candidates(text, active);
    if (starts.size === 0) return { hits: [], complete: true, ran: [] };
    const answer = await exchange(jobsOf(text, starts), limit);
    const ran = [...starts.keys()].map((index) => rules[index].id);
    if (answer === null) return { hits: [], complete: false, ran };
    const hits = answer.found
      .map(([index, start, end, secretStart, secretEnd, lone]) => ({ rule: rules[index], start, end, secretStart, secretEnd, lone: lone === 1 }))
      .filter((hit) => passesFilters(hit.rule, text.slice(hit.secretStart, hit.secretEnd)));
    return { hits, complete: true, ran };
  }

  function scan(text, { profile = "block", budget = budgetMs } = {}) {
    const active = profile === "mask" ? () => true : (rule) => rule.kind !== "contextual";
    const limit = Math.max(budget, (text.length / MIB) * BUDGET_MS_PER_MB);
    const result = queue.then(() => run(text, active, limit));
    queue = result.then(() => undefined, () => undefined);
    return result;
  }

  async function close() {
    await queue;
    const stopped = channel;
    channel = null;
    if (stopped !== null) {
      stopped.dead = true;
      await stopped.worker.terminate();
    }
  }

  return Object.freeze({ scan, close });
}
