const B62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const ALPHABETS = Object.freeze({ b62: B62, b64u: `${B62}-_`, hex: "0123456789abcdef", dig: "0123456789", up: "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567" });
const CRC_LENGTH = 6;
const COVERED = "covered";
const HEURISTIC = "heuristic";
const UNCOVERED = "uncovered";

export const DEFAULT_SEED = 20251123;
export const PER_FAMILY = 5;

const github = (letter) => [`github-${letter}`, `gh${letter}_`, [["b62", 30]], "", { crc: true }];

export const FAMILIES = Object.freeze([
  ...["p", "o", "u", "s", "r"].map(github),
  ["github-fine", "github_pat_", [["b62", 22], ["b62", 59]], "_", {}],
  ["gitlab-pat", "glpat-", [["b64u", 20]], "", {}],
  ["slack-bot", "xoxb-", [["dig", 12], ["dig", 13], ["b62", 24]], "-", {}],
  ["stripe-sk", "sk_live_", [["b62", 24]], "", {}],
  ["stripe-rk", "rk_live_", [["b62", 24]], "", {}],
  ["stripe-whsec", "whsec_", [["b62", 32]], "", {}],
  ["aws-akia", "AKIA", [["up", 16]], "", {}],
  ["aws-asia", "ASIA", [["up", 16]], "", {}],
  ["sendgrid", "SG.", [["b64u", 22], ["b64u", 43]], ".", {}],
  ["npm", "npm_", [["b62", 30]], "", { crc: true }],
  ["pypi", "pypi-AgEIcHlwaS5vcmc", [["b64u", 70]], "", {}],
  ["shopify", "shpat_", [["hex", 32]], "", {}],
  ["mailgun", "key-", [["hex", 32]], "", {}],
  ["huggingface", "hf_", [["b62", 34]], "", {}],
  ["grafana-sa", "glsa_", [["b62", 32], ["hex", 8]], "_", {}],
  ["heroku", "HRKU-", [["b64u", 60]], "", {}],
  ["groq", "gsk_", [["b62", 52]], "", {}],
  ["perplexity", "pplx-", [["b62", 48]], "", {}],
  ["replicate", "r8_", [["b62", 37]], "", {}],
  ["pulumi", "pul-", [["hex", 40]], "", {}],
  ["newrelic", "NRAK-", [["up", 27]], "", {}],
  ["square", "sq0atp-", [["b64u", 22]], "", {}],
  ["vault", "hvs.", [["b64u", 90]], "", {}],
  ["doppler", "dp.pt.", [["b62", 43]], "", {}],
  ["atlassian", "ATATT3", [["b64u", 180]], "", {}],
  ["notion", "ntn_", [["b62", 46]], "", {}],
  ["figma", "figd_", [["b64u", 40]], "", {}],
  ["anthropic", "sk-ant-api03-", [["b64u", 93]], "", { tail: "AA" }],
  ["google", "AIza", [["b64u", 35]], "", { kind: HEURISTIC }],
  ["digitalocean", "dop_v1_", [["hex", 64]], "", { kind: HEURISTIC }],
  ["databricks", "dapi", [["hex", 32]], "", { kind: HEURISTIC }],
  ["linear", "lin_api_", [["b62", 40]], "", { kind: HEURISTIC }],
  ["postman", "PMAK-", [["hex", 24], ["hex", 34]], "-", { kind: HEURISTIC }],
  ["docker", "dckr_pat_", [["b64u", 27]], "", { kind: HEURISTIC }],
  ["sentry", "sntryu_", [["hex", 64]], "", { kind: HEURISTIC }],
  ["openai", "sk-proj-", [["b64u", 80]], "", { kind: HEURISTIC }],
  ["xai", "xai-", [["b62", 80]], "", { kind: HEURISTIC }],
  ["twilio", "SK", [["hex", 32]], "", { kind: UNCOVERED }],
  ["mailchimp", "", [["hex", 32]], "", { kind: UNCOVERED, tail: "-us12" }],
]);

export function random(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

const CRC_TABLE = Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});

export function crc32(text) {
  let value = 0xffffffff;
  for (const byte of Buffer.from(text)) value = CRC_TABLE[(value ^ byte) & 0xff] ^ (value >>> 8);
  return (value ^ 0xffffffff) >>> 0;
}

export function checksumTail(text) {
  let value = crc32(text);
  let tail = "";
  while (tail.length < CRC_LENGTH) {
    tail = B62[value % 62] + tail;
    value = Math.floor(value / 62);
  }
  return tail;
}

const draw = (next, alphabet, length) => Array.from({ length }, () => ALPHABETS[alphabet][Math.floor(next() * ALPHABETS[alphabet].length)]).join("");

function seedOf(family, next) {
  const [, prefix, parts, separator, options] = family;
  const body = parts.map(([alphabet, length]) => draw(next, alphabet, length)).join(separator);
  const checked = options.crc === true ? `${body}${checksumTail(body)}` : body;
  return `${prefix}${checked}${options.tail ?? ""}`;
}

const CONTEXTS = Object.freeze([
  (seed) => `deploy with ${seed} then restart the service`,
  (seed) => `value=${seed}`,
  (seed) => `{"data": "${seed}", "ok": true}`,
  (seed) => `${seed}`,
]);

export function generateCorpus({ seed = DEFAULT_SEED, perFamily = PER_FAMILY } = {}) {
  const next = random(seed);
  const entries = [];
  for (const family of FAMILIES) {
    for (let index = 0; index < perFamily; index += 1) {
      const secret = seedOf(family, next);
      const text = CONTEXTS[(entries.length + index) % CONTEXTS.length](secret);
      const start = text.indexOf(secret);
      entries.push({ family: family[0], kind: family[4].kind ?? COVERED, text, start, end: start + secret.length });
    }
  }
  return entries;
}

export const kindsOf = (entries, kind) => entries.filter((entry) => entry.kind === kind);
