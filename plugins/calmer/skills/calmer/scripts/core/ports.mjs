const lock = (value) => Object.freeze(value);
const names = (...list) => lock(list);

export const NEUTRAL_ENUMS = lock({
  personKind: names("human", "bot", "app", "unknown"),
  association: names("owner", "member", "collaborator", "contributor", "first_time", "none"),
  reviewState: names("approved", "changes_requested", "commented", "dismissed", "pending"),
  checkState: names("queued", "running", "completed", "missing"),
  checkResult: names("success", "failure", "neutral", "cancelled", "skipped", "timed_out", "needs_action"),
  failureClass: names("infra", "test"),
  mergeState: names("clean", "blocked", "behind", "conflicts", "draft", "unstable", "unknown"),
  decision: names("approved", "changes_requested", "review_required", "none"),
  viewerPermission: names("write", "read"),
  severity: names("top", "lower"),
});

export const REVIEW_REASONS = names(
  "all_green", "scoped_wait", "ci_running", "ci_red", "check_action_required", "review_pending", "changes_requested",
  "approval_stale", "review_skipped", "reviewer_timeout", "reviewer_unavailable", "approval_required", "blocked_by_rules",
  "conflicts", "behind_base", "draft", "queued", "left_queue", "round_cap_ci", "round_cap_review", "merged", "closed", "maintainers",
);

export const SNAPSHOT_KEYS = names(
  "id", "headSha", "headPushedAt", "viewerPermission", "draft", "ci", "checks", "reviews", "threads", "requested", "decision", "mergeState",
  "queue", "history", "author", "updatedAt",
);
export const PERSON_KEYS = names("id", "login", "kind", "association", "writeAccess");
export const CHANGE_HOST_METHODS = names("snapshot", "merge", "requestReviews", "reply", "resolveThread", "rerunChecks", "checks", "queue", "refUrl");
export const CHANGE_HOST_TOOLS = names("readText", "pullFor", "openPullsOfMine");
export const REF_KINDS = names("commit", "file", "pr", "issue");
export const WORK_ITEM_METHODS = names("get", "list", "create", "claim");
export const WORK_ITEM_TOOLS = names(
  "preflight", "addBlockedBy", "readback", "findMarked", "ensureMilestone", "syncPlan", "labels", "createLabel", "archiveLabel",
  "validateIssues", "validateTree", "validateUp", "validateLabels", "fixLabels", "iterationField", "updateIterations", "comments",
);
export const PROVIDER_FUNCTIONS = names("probes", "contracts", "guardPatterns", "scopeFacts");
export const UPSTREAM_METHODS = names("viewer", "repoPolicy", "fork", "push", "createPull", "createIssue", "search");
export const UPSTREAM_TARGET = "github.com/ctxr-dev/calmer";
const FORMER_NAME = ["github", "dev", "methodology"].join("-");
export const UPSTREAM_ALIASES = Object.freeze([`github.com/ctxr-dev/${FORMER_NAME}`]);
export const CLIENT_FIELDS = names("id", "detect", "version", "floors", "questionLimits", "shellKeepsCwd", "payloadCwdFollows", "sessionStartShape", "denyForm");
export const DENY_FORM_VALUES = names("exit2", "json", "none");

const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value) => typeof value === "string" && value !== "";
const isTime = (value) => typeof value === "string" && !Number.isNaN(Date.parse(value));
const oneOf = (list, value) => list.includes(value);
const mustBe = (list) => `one of ${list.join(", ")}`;

export function checkPerson(person, where = "person") {
  if (!isObject(person)) return [`${where} must be an object`];
  const problems = [];
  if (!isText(person.id)) problems.push(`${where}.id must be a non-empty string`);
  if (!isText(person.login)) problems.push(`${where}.login must be a non-empty string`);
  if (!oneOf(NEUTRAL_ENUMS.personKind, person.kind)) problems.push(`${where}.kind must be ${mustBe(NEUTRAL_ENUMS.personKind)}`);
  if (!oneOf(NEUTRAL_ENUMS.association, person.association)) problems.push(`${where}.association must be ${mustBe(NEUTRAL_ENUMS.association)}`);
  if (typeof person.writeAccess !== "boolean") problems.push(`${where}.writeAccess must be a boolean`);
  return problems;
}

function checkList(list, where, checker) {
  if (!Array.isArray(list)) return [`${where} must be an array`];
  return list.flatMap((item, index) => checker(item, `${where}[${index}]`));
}

function checkFields(item, where, rules) {
  if (!isObject(item)) return [`${where} must be an object`];
  return Object.entries(rules).flatMap(([key, rule]) => (rule.ok(item[key]) ? [] : [`${where}.${key} must be ${rule.say}`]));
}

const text = { ok: isText, say: "a non-empty string" };
const time = { ok: isTime, say: "a timestamp" };
const flag = { ok: (value) => typeof value === "boolean", say: "a boolean" };
const choice = (list) => ({ ok: (value) => oneOf(list, value), say: mustBe(list) });
const orNull = (rule) => ({ ok: (value) => value === null || rule.ok(value), say: `null or ${rule.say}` });
const person = (where) => (item) => checkPerson(item, where);

const whole = { ok: Number.isInteger, say: "an integer" };

function checkThread(item, where) {
  return [
    ...checkFields(item, where, { id: text, resolved: flag, outdated: flag, severity: choice(NEUTRAL_ENUMS.severity) }),
    ...person(`${where}.author`)(item?.author),
    ...person(`${where}.lastAuthor`)(item?.lastAuthor),
    ...checkList(item?.commenters, `${where}.commenters`, (commenter, at) => checkPerson(commenter, at)),
  ];
}

function checkHistory(history) {
  if (!isObject(history)) return ["snapshot.history must be an object"];
  return ["ciRedHeads", "reviewRedHeads"].flatMap((key) => checkList(history[key], `snapshot.history.${key}`, (head, where) => (isText(head) ? [] : [`${where} must be a non-empty string`])));
}

export function checkSnapshot(snapshot) {
  if (!isObject(snapshot)) return ["a snapshot must be an object"];
  const missing = SNAPSHOT_KEYS.filter((key) => !(key in snapshot));
  const problems = missing.map((key) => `${key} is missing`);
  const present = (key, found) => (key in snapshot ? found : []);
  problems.push(...present("id", checkFields(snapshot, "snapshot", { id: text }).filter(() => !isText(snapshot.id))));
  for (const [key, rule] of [["headSha", text], ["headPushedAt", time], ["viewerPermission", choice(NEUTRAL_ENUMS.viewerPermission)], ["draft", flag], ["updatedAt", time], ["decision", choice(NEUTRAL_ENUMS.decision)], ["mergeState", choice(NEUTRAL_ENUMS.mergeState)]]) {
    if (key in snapshot && !rule.ok(snapshot[key])) problems.push(`snapshot.${key} must be ${rule.say}`);
  }
  if ("ci" in snapshot) problems.push(...checkFields(snapshot.ci, "snapshot.ci", { state: choice(NEUTRAL_ENUMS.checkState), result: orNull(choice(NEUTRAL_ENUMS.checkResult)) }));
  if ("checks" in snapshot) problems.push(...checkList(snapshot.checks, "snapshot.checks", (item, where) => checkFields(item, where, { name: text, required: flag, state: choice(NEUTRAL_ENUMS.checkState), result: orNull(choice(NEUTRAL_ENUMS.checkResult)), attempt: orNull(whole), failureClass: orNull(choice(NEUTRAL_ENUMS.failureClass)) })));
  if ("reviews" in snapshot) problems.push(...checkList(snapshot.reviews, "snapshot.reviews", (item, where) => [...checkFields(item, where, { state: choice(NEUTRAL_ENUMS.reviewState), at: time, sha: text }), ...person(`${where}.author`)(item?.author)]));
  if ("threads" in snapshot) problems.push(...checkList(snapshot.threads, "snapshot.threads", checkThread));
  if ("requested" in snapshot) problems.push(...checkList(snapshot.requested, "snapshot.requested", (item, where) => [...checkFields(item, where, { at: time }), ...person(`${where}.who`)(item?.who)]));
  if ("queue" in snapshot && snapshot.queue !== null) problems.push(...checkFields(snapshot.queue, "snapshot.queue", { position: { ok: Number.isInteger, say: "an integer" }, state: text }));
  if ("history" in snapshot) problems.push(...checkHistory(snapshot.history));
  if ("author" in snapshot) problems.push(...checkPerson(snapshot.author, "snapshot.author"));
  return problems;
}

function checkMembers(group, allowed, where) {
  if (group === undefined) return [];
  if (!isObject(group)) return [`${where} must be an object`];
  return Object.entries(group).flatMap(([key, value]) => {
    if (!allowed.includes(key)) return [`${where}.${key} is not a known member`];
    return typeof value === "function" ? [] : [`${where}.${key} must be a function`];
  });
}

export function checkProvider(provider) {
  if (!isObject(provider)) return ["a provider must be an object"];
  const problems = [];
  if (!isText(provider.id)) problems.push("provider.id must be a non-empty string");
  if (provider.capabilities !== undefined && !Array.isArray(provider.capabilities)) problems.push("provider.capabilities must be an array of names");
  problems.push(...checkMembers(provider.changeHost, [...CHANGE_HOST_METHODS, ...CHANGE_HOST_TOOLS], "provider.changeHost"));
  problems.push(...checkMembers(provider.workItems, [...WORK_ITEM_METHODS, ...WORK_ITEM_TOOLS], "provider.workItems"));
  for (const name of PROVIDER_FUNCTIONS) {
    if (provider[name] !== undefined && typeof provider[name] !== "function") problems.push(`provider.${name} must be a function`);
  }
  return problems;
}

export function capabilityOf(provider, path) {
  const [group, member] = String(path).split(".");
  const found = provider?.[group]?.[member];
  return typeof found === "function" ? found : undefined;
}

export function providerCapabilities(provider) {
  const found = new Set(provider?.capabilities ?? []);
  if (provider?.changeHost && Object.keys(provider.changeHost).length > 0) found.add("change-host");
  if (provider?.workItems && Object.keys(provider.workItems).length > 0) found.add("work-items");
  return found;
}

export function checkUpstream(upstream) {
  if (!isObject(upstream)) return ["an upstream must be an object"];
  return UPSTREAM_METHODS.filter((name) => typeof upstream[name] !== "function").map((name) => `upstream.${name} must be a function`);
}

export function checkClientAdapter(adapter) {
  if (!isObject(adapter)) return ["a client adapter must be an object"];
  const problems = CLIENT_FIELDS.filter((name) => !(name in adapter)).map((name) => `adapter.${name} is missing`);
  if ("denyForm" in adapter && !oneOf(DENY_FORM_VALUES, adapter.denyForm)) problems.push(`adapter.denyForm must be ${mustBe(DENY_FORM_VALUES)}`);
  for (const name of ["detect", "version"]) if (name in adapter && typeof adapter[name] !== "function") problems.push(`adapter.${name} must be a function`);
  for (const name of ["shellKeepsCwd", "payloadCwdFollows"]) if (name in adapter && typeof adapter[name] !== "boolean") problems.push(`adapter.${name} must be a boolean`);
  return problems;
}

const fact = (values) => lock({ ...values });

export const CLIENT_FACTS = lock({
  claude: fact({
    denyForm: "json", resultEvent: "PostToolUse", resultMask: "updatedToolOutput", failedCallEvent: "PostToolUseFailure", failedCallMask: false,
    askWithoutUi: "denies", askUnderBypass: "denies", askTextMax: 1099, askLinesMax: 14, testedUpTo: "2.1.145",
    shellKeepsCwd: true, payloadCwdFollows: true,
  }),
  codex: fact({
    denyForm: "json", resultEvent: "PostToolUse", resultMask: "tool_result", failedCallEvent: null, failedCallMask: false,
    askWithoutUi: "passes", askUnderBypass: "passes", askTextMax: null, askLinesMax: null, testedUpTo: "0.134.0",
    shellKeepsCwd: false, payloadCwdFollows: false,
  }),
  omp: fact({
    denyForm: "json", resultEvent: "tool_result", resultMask: "tool_result", failedCallEvent: "tool_result", failedCallMask: true,
    askWithoutUi: "denies", askUnderBypass: "denies", askTextMax: 1000, askLinesMax: 14, testedUpTo: "19.3.0",
    shellKeepsCwd: false, payloadCwdFollows: false,
  }),
});

export function createClientAdapter(id, members = {}) {
  const facts = CLIENT_FACTS[id];
  if (facts === undefined) throw new Error(`calmer: no measured facts for the client "${id}"`);
  return lock({
    detect: () => null,
    version: () => null,
    floors: lock({}),
    sessionStartShape: null,
    ...members,
    id,
    denyForm: facts.denyForm,
    shellKeepsCwd: facts.shellKeepsCwd,
    payloadCwdFollows: facts.payloadCwdFollows,
    questionLimits: lock({ textMax: facts.askTextMax, linesMax: facts.askLinesMax }),
    facts,
  });
}
