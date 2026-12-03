import { readFileSync } from "node:fs";
import { join } from "node:path";
import { FolderError, compileSchema, loadFolder } from "../data.mjs";

export const MIN_RULES = 1000;
export const MAX_SHARD_LINES = 250;
export const DEFAULT_WINDOW = Object.freeze({ before: 300, after: 3000 });
export const LONG_WINDOW = Object.freeze({ before: 0, after: 16384 });
export const WINDOW_CAP = 65536;
export const LENGTH_MODES = Object.freeze(["exact", "class", "none"]);

const SHARD_NAME = /^(?:v0|([12])-\d{2})\.jsonl$/;
const PREFIX_NAME = /^[A-Za-z0-9_.-]{1,8}$/;
const SAMPLE_COUNT = 6;
const SHARDS_LABEL = "shards";

const EXAMPLE = {
  oneOf: [
    { type: "string", minLength: 1 },
    { type: "array", minItems: 2, maxItems: 2, items: { type: "string", minLength: 1 } },
  ],
};

const RULE_SCHEMA = {
  type: "object",
  required: ["id", "source", "tier", "literals", "regex", "flags", "examples"],
  additionalProperties: false,
  properties: {
    id: { type: "string", pattern: "^[a-z0-9][a-z0-9._-]*/[a-z0-9][a-z0-9._/-]*$" },
    source: { type: "string", minLength: 1 },
    tier: { enum: [1, 2] },
    literals: { type: "array", minItems: 1, items: { type: "string", minLength: 3, maxLength: 64, pattern: "^[\\x20-\\x7e]+$" } },
    regex: { type: "string", minLength: 1 },
    flags: { type: "string", pattern: "^[imsu]*$" },
    examples: { type: "array", minItems: 1, items: EXAMPLE },
    minEntropy: { type: "number", minimum: 0, maximum: 8 },
    minLength: { type: "integer", minimum: 1 },
    prefix: { type: "string", minLength: 1, maxLength: 8 },
    heuristic: { type: "boolean" },
  },
};

const PREFIX_SCHEMA = {
  type: "object",
  required: ["v", "prefixes"],
  additionalProperties: false,
  properties: { v: { const: 1 }, prefixes: { type: "object", additionalProperties: { enum: LENGTH_MODES } } },
};

const MANIFEST_SCHEMA = {
  type: "object",
  required: ["datasetSha256", "ruleCount"],
  properties: { datasetSha256: { type: "string", pattern: "^[0-9a-f]{64}$" }, ruleCount: { type: "integer", minimum: 0 } },
};

const checkRuleShape = compileSchema(RULE_SCHEMA);
const checkPrefixShape = compileSchema(PREFIX_SCHEMA);
const checkManifestShape = compileSchema(MANIFEST_SCHEMA);

export const joinExample = (example) => (Array.isArray(example) ? example.join("") : example);

const QUANTIFIER = /(?<!\\)\{(\d+)(?:,(\d*))?\}/g;

export function windowOf(regex) {
  let reach = 0;
  for (const [, low, high] of regex.matchAll(QUANTIFIER)) reach += Number(high === undefined || high === "" ? low : high);
  if (reach <= DEFAULT_WINDOW.after) return DEFAULT_WINDOW;
  const covered = Math.min(reach, WINDOW_CAP);
  return Object.freeze({ before: covered, after: covered + DEFAULT_WINDOW.after });
}

export const labelOf = (id) => id.slice(id.indexOf("/") + 1).replaceAll(/[-_/]+/g, " ");

function describe(rule, kind, lengthMode, window) {
  return {
    id: rule.id,
    source: rule.source,
    tier: rule.tier,
    kind,
    label: labelOf(rule.id),
    literals: rule.literals,
    regex: rule.regex,
    flags: rule.flags,
    examples: rule.examples.map(joinExample),
    prefix: rule.prefix ?? null,
    lengthMode,
    heuristic: rule.heuristic === true,
    contextual: kind === "contextual",
    minEntropy: rule.minEntropy ?? 0,
    minLength: rule.minLength ?? 0,
    window,
  };
}

const core = (name, literals, regex, flags, examples, extra = {}) => {
  const rule = describe({ id: `calmer/${name}`, source: "calmer", tier: 1, literals, regex, flags, examples, ...extra.rule }, "core", extra.lengthMode ?? "class", extra.window ?? DEFAULT_WINDOW);
  return Object.freeze({ ...rule, minEntropy: extra.minEntropy ?? 0, minLength: extra.minLength ?? 0 });
};

const NAME_WORDS = "password|passwd|pwd|secret|token|api[_-]?key|apikey|access[_-]?key|private[_-]?key|auth[_-]?key|client[_-]?secret|credential";
const VALUE = "[^\\s\"'`,;&|(){}\\[\\]<>\\\\]";
const PEM_HEAD = "-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY(?: BLOCK)?-----";

export const CORE_RULES = Object.freeze([
  core("pem", ["-----BEGIN"], `${PEM_HEAD}(?<secret>[\\s\\S]*?)-----END (?:[A-Z0-9 ]+ )?PRIVATE KEY(?: BLOCK)?-----|${PEM_HEAD}(?<lone>[\\s\\S]*)`, "i",
    [["-----BEGIN RSA ", "PRIVATE KEY-----\nSEEDSEEDSEEDSEEDSEEDSEEDSEEDSEEDSEEDSEEDSEED\nSEEDSEEDSEEDSEED\n-----END RSA PRIVATE KEY-----"], ["-----BEGIN ", "PRIVATE KEY-----\nSEEDSEEDSEEDSEEDSEEDSEEDSEEDSEED\n-----END PRIVATE KEY-----"]], { window: LONG_WINDOW, lengthMode: "none" }),
  core("jwt", ["eyJ"], "\\beyJ[A-Za-z0-9_-]{10,}(?:\\.[A-Za-z0-9_-]*){2,4}", "",
    [["eyJhbGciOiJIUzI1NiJ9", ".eyJzdWIiOiJTRUVEU0VFRCJ9.SEEDSEEDSEEDSEEDSEED"]], { rule: { prefix: "eyJ" }, lengthMode: "none", window: LONG_WINDOW }),
  core("url-credentials", ["://"], "\\b[a-z][a-z0-9+.-]{1,15}://[^\\s:@/?#]+:(?<secret>[^\\s@/?#]{6,})@", "i",
    [["https://deploy:", "SEEDpassw0rdSEED@example.test/repo.git"]], { minEntropy: 2.5, minLength: 6 }),
  core("netrc", ["machine"], "\\bmachine\\s+\\S+\\s+(?:login\\s+\\S+\\s+)?password\\s+(?<secret>\\S{6,})", "i",
    [["machine example.test login deploy pass", "word SEEDnetrcSEED99"]], { minEntropy: 2.5, minLength: 6 }),
  core("npmrc", ["_auth", "_password"], "(?:^|\\s)(?:\\/\\/[^\\s:=]+\\/:)?_(?:authToken|auth|password)\\s*=\\s*[\"']?(?<secret>[^\\s\"']{8,})", "im",
    [["//registry.example.test/:_auth", "Token=SEEDnpmrcTokenSEED00"]], { minEntropy: 2.5, minLength: 8 }),
  core("authorization-header", ["authorization", "x-api-key", "x-auth-token", "x-access-token", "private-token"],
    "\\b(?:(?:proxy-)?authorization|x-api-key|x-auth-token|x-access-token|private-token)[\"']?\\s*[:=]\\s*[\"']?(?:(?:bearer|basic|token|digest|negotiate)\\s+)?(?<secret>[A-Za-z0-9._~+/=-]{8,})", "i",
    [["Authorization: Bear", "er SEEDbearerSEED0099"], ["Authorization: Bas", "ic dXNlcjpTRUVEcGFzcw=="]], { minEntropy: 2.5, minLength: 8 }),
  core("slack-webhook", ["hooks.slack.com"], "https://hooks\\.slack\\.com/(?:services|workflows|triggers)/(?<secret>[A-Za-z0-9/_-]{20,})", "i",
    [["https://hooks.slack.com/services/", "T0SEED000/B0SEED000/SEEDSEEDSEEDSEEDSEEDSEED"]]),
  core("discord-webhook", ["discord.com/api/webhooks", "discordapp.com/api/webhooks"], "discord(?:app)?\\.com/api/webhooks/\\d{15,}/(?<secret>[A-Za-z0-9_-]{30,})", "i",
    [["https://discord.com/api/webhooks/", "100000000000000000/SEEDSEEDSEEDSEEDSEEDSEEDSEEDSEEDSEED"]]),
  core("azure-sas", ["sig="], "[?&](?:sv|ss|srt|sp|se|st|spr|sr|skoid|sktid)=[^\\s&]*(?:&[a-z]+=[^\\s&]*)*&sig=(?<secret>[A-Za-z0-9%+/=_-]{20,})", "i",
    [["https://seed.blob.core.windows.net/c?sv=2022-11-02&se=2030-01-01&sp=r&", "sig=SEEDSEEDSEEDSEEDSEEDSEED%3D"]]),
  core("azure-connection-string", ["AccountKey=", "SharedAccessKey=", "SharedAccessSignature="], "\\b(?:AccountKey|SharedAccessKey|SharedAccessSignature)=(?<secret>[A-Za-z0-9+/=_%-]{16,})", "i",
    [["DefaultEndpointsProtocol=https;AccountName=seed;", "AccountKey=SEEDa1B2c3D4e5F6g7H8i9J0+/==;"]], { minEntropy: 2.5, minLength: 16 }),
  core("named-assignment", ["password", "passwd", "pwd", "secret", "token", "api_key", "api-key", "apikey", "access_key", "access-key", "private_key", "private-key", "auth_key", "credential"],
    `\\b[A-Za-z0-9_.-]*(?:${NAME_WORDS})s?[A-Za-z0-9_.-]*[\"']?(?:\\s*[:=]\\s*|>)[\"']?(?<secret>${VALUE}{12,})`, "i",
    [["SEED_API_TOKEN=", "SEEDa1B2c3D4e5F6g7H8"], ["\"client_secret\": \"", "SEEDz9Y8x7W6v5U4t3S2\""]], { minEntropy: 3.2, minLength: 12 }),
]);

export const CORE_IDS = new Set(CORE_RULES.map((rule) => rule.id));

export const CANARIES = Object.freeze([
  Object.freeze({ rule: "calmer/pem", text: CORE_RULES[0].examples[0] }),
  Object.freeze({ rule: "calmer/jwt", text: CORE_RULES[1].examples[0] }),
  Object.freeze({ rule: "calmer/slack-webhook", text: CORE_RULES[6].examples[0] }),
]);

function ruleProblems(entry, registry) {
  const { value } = entry;
  const found = [];
  if (value.tier === 2 && (value.minEntropy === undefined || value.minLength === undefined)) found.push(`${value.id}: a tier 2 rule needs minEntropy and minLength`);
  if (value.tier === 1 && (value.minEntropy !== undefined || value.minLength !== undefined)) found.push(`${value.id}: minEntropy and minLength belong to tier 2 rules`);
  if (value.prefix !== undefined && !Object.hasOwn(registry, value.prefix)) found.push(`${value.id}: prefix "${value.prefix}" is not registered in prefixes.json`);
  try {
    new RegExp(value.regex, `${value.flags}gd`);
  } catch (error) {
    found.push(`${value.id}: regex does not compile (${error.message})`);
  }
  const shard = SHARD_NAME.exec(entry.file.slice(SHARDS_LABEL.length + 1));
  if (shard === null) found.push(`${entry.file}: not a shard name; shards are v0.jsonl or <tier>-<nn>.jsonl`);
  else if (shard[1] !== undefined && Number(shard[1]) !== value.tier) found.push(`${entry.file}:${entry.line}: a tier ${value.tier} rule in the tier ${shard[1]} shard`);
  if (entry.line > MAX_SHARD_LINES) found.push(`${entry.file}:${entry.line}: a shard holds at most ${MAX_SHARD_LINES} lines; this one holds more than ${MAX_SHARD_LINES} lines`);
  return found;
}

function readJson(read, path, name, schema, problems) {
  let value;
  try {
    value = JSON.parse(Buffer.from(read(path)).toString("utf8"));
  } catch {
    problems.push(`${name} cannot be read or is not valid JSON`);
    return undefined;
  }
  for (const problem of schema(value)) problems.push(`${name}: ${problem}`);
  return value;
}

function readRegistry(read, dir, problems) {
  const value = readJson(read, join(dir, "prefixes.json"), "prefixes.json", checkPrefixShape, problems);
  const registry = value?.prefixes ?? {};
  for (const name of Object.keys(registry)) if (!PREFIX_NAME.test(name)) problems.push(`prefixes.json: "${name}" is not a prefix of 1 to 8 characters`);
  return registry;
}

function readShards(read, dir, registry, problems) {
  try {
    const { entries, digest } = loadFolder(join(dir, SHARDS_LABEL), { schema: checkRuleShape, read, label: SHARDS_LABEL });
    for (const entry of entries) problems.push(...ruleProblems(entry, registry));
    return { entries, digest };
  } catch (error) {
    if (!(error instanceof FolderError)) throw error;
    problems.push(...error.problems);
    return { entries: [], digest: null };
  }
}

function checkManifest(read, dir, digest, count, requireManifest, problems) {
  let found = true;
  try {
    read(join(dir, "manifest.json"));
  } catch {
    found = false;
  }
  if (!found) {
    if (requireManifest) problems.push("manifest.json is missing, so the shards cannot be checked");
    return;
  }
  const manifest = readJson(read, join(dir, "manifest.json"), "manifest.json", checkManifestShape, problems);
  if (manifest === undefined || problems.some((problem) => problem.startsWith("manifest.json"))) return;
  if (digest !== null && manifest.datasetSha256 !== digest) problems.push("manifest.json: datasetSha256 does not match the shards that were read");
  if (manifest.ruleCount !== count) problems.push(`manifest.json counts ${manifest.ruleCount} rules but the shards hold ${count}`);
}

function dataRule(entry, registry) {
  const { value } = entry;
  const heuristic = value.heuristic === true;
  const kind = value.tier === 2 || heuristic ? "contextual" : "anchored";
  const lengthMode = value.prefix === undefined ? "class" : registry[value.prefix];
  return Object.freeze(describe(value, kind, lengthMode, windowOf(value.regex)));
}

export function loadRules({ dir, read = readFileSync, minRules = MIN_RULES, requireManifest = true } = {}) {
  const problems = [];
  const registry = readRegistry(read, dir, problems);
  const { entries, digest } = readShards(read, dir, registry, problems);
  const seen = new Map();
  for (const entry of entries) {
    const first = seen.get(entry.value.id);
    if (first !== undefined) problems.push(`${entry.value.id} is defined twice (${first} and ${entry.file}:${entry.line})`);
    else if (CORE_IDS.has(entry.value.id)) problems.push(`${entry.value.id} is a core rule and cannot be defined in a shard`);
    seen.set(entry.value.id, `${entry.file}:${entry.line}`);
  }
  checkManifest(read, dir, digest, entries.length, requireManifest, problems);
  const usable = problems.length === 0;
  const shortfall = entries.length < minRules;
  if (shortfall) problems.push(`the dataset holds fewer than ${minRules} rules (it holds ${entries.length})`);
  const rules = usable ? [...CORE_RULES, ...entries.map((entry) => dataRule(entry, registry))] : [...CORE_RULES];
  return { ok: problems.length === 0, problems, rules, digest, ruleCount: entries.length, shortfall };
}

export function sampleCanaries(rules) {
  const data = rules.filter((rule) => rule.kind !== "core");
  const step = Math.max(1, Math.floor(data.length / SAMPLE_COUNT));
  const sampled = [];
  for (let index = 0; index < data.length && sampled.length < SAMPLE_COUNT; index += step) {
    sampled.push({ rule: data[index].id, text: data[index].examples[0] });
  }
  return [...CANARIES, ...sampled];
}
