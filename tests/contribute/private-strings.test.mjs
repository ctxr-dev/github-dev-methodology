import assert from "node:assert/strict";
import { userInfo } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { MIN_TOKEN, PRIVATE_KINDS, accountOf, checkPrivateStrings, gitEnvOverlay, privateStringsReason } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/private-strings.mjs";
import { git, layerAt, put, repoAt, sandbox, switchesOn, world } from "./lib/checks-world.mjs";

const diff = (text) => [{ place: "diff", text }];
const kinds = (ports, text) => checkPrivateStrings(ports, diff(text)).hits.map((hit) => hit.kind);
const seedRepository = (home, owner, repo) => put(join(home, "repos", "github.com", owner, repo, "marker"), "");
const FORMER_NAME = ["github", "dev", "methodology"].join("-");

test("the kinds and the least length are the ones of the design", () => {
  assert.deepEqual([...PRIVATE_KINDS], ["home-path", "user-name", "git-setting", "owner", "repository", "login", "team", "host", "tracker", "config-key", "work-key"]);
  assert.equal(MIN_TOKEN, 6);
});

test("a home path in the diff stops the check with the kind and the place and never the string", (t) => {
  const w = world(t);
  const result = checkPrivateStrings(w.ports, diff(`+const path = "${w.acct}/projects/x";`));
  assert.equal(result.ok, false);
  assert.deepEqual(result.hits, [{ kind: "home-path", place: "diff" }]);
  assert.deepEqual(result.lines, ["The diff holds the path of your home folder."]);
  assert.equal(JSON.stringify(result).includes(w.acct), false);
});

test("a clean text passes with no hit and no line", (t) => {
  const w = world(t);
  assert.deepEqual(checkPrivateStrings(w.ports, diff("+export const total = 3;")), { ok: true, hits: [], lines: [] });
});

test("HOME, USER and GIT_CONFIG_GLOBAL in front of the CLI cannot hide the real home, name or address", (t) => {
  const decoyFolder = sandbox(t, "decoy");
  const decoy = put(join(decoyFolder, "gitconfig"), "[user]\n\temail = decoy@elsewhere.test\n\tname = Decoy Person\n");
  const w = world(t, { user: "realuser1", env: { HOME: "/tmp/h", USER: "x", GIT_CONFIG_GLOBAL: decoy } });
  const found = checkPrivateStrings(w.ports, diff(`${w.acct}/x realuser1 real.person@acme.test`));
  assert.deepEqual(found.hits.map((hit) => hit.kind).sort(), ["git-setting", "home-path", "user-name"]);
  assert.equal(checkPrivateStrings(w.ports, diff("decoy@elsewhere.test and Decoy Person")).ok, true);
});

test("one address in the global file and another in the session repository are both found", (t) => {
  const w = world(t, { email: "global.me@acme.test" });
  const ports = { ...w.ports, sessionRoot: repoAt(t, { email: "local.me@work.test" }) };
  assert.deepEqual(kinds(ports, "global.me@acme.test"), ["git-setting"]);
  assert.deepEqual(kinds(ports, "local.me@work.test"), ["git-setting"]);
  assert.deepEqual(kinds(w.ports, "local.me@work.test"), []);
});

test("an identity held only by an include.path file or an includeIf gitdir file is found", (t) => {
  const session = repoAt(t, { label: "incl" });
  const acct = sandbox(t, "acct");
  put(join(acct, ".gitconfig-plain"), "[user]\n\temail = plain.include@acme.test\n");
  put(join(acct, ".gitconfig-work"), "[user]\n\temail = conditional@acme.test\n");
  put(join(acct, ".gitconfig"), `[include]\n\tpath = ${join(acct, ".gitconfig-plain")}\n[includeIf "gitdir:${session}/"]\n\tpath = ${join(acct, ".gitconfig-work")}\n`);
  const w = world(t);
  const ports = { ...w.ports, who: { home: acct, user: "someone" }, sessionRoot: session };
  assert.deepEqual(kinds(ports, "plain.include@acme.test"), ["git-setting"]);
  assert.deepEqual(kinds(ports, "conditional@acme.test"), ["git-setting"]);
});

test("the recorded git reads each value with --includes, --get-all and -C set to the session repository", (t) => {
  const w = world(t);
  const session = repoAt(t, { email: "local.me@work.test" });
  const calls = [];
  const exec = { run: (tool, args, options) => { calls.push({ tool, args, options }); return w.exec.run(tool, args, options); } };
  checkPrivateStrings({ ...w.ports, exec, sessionRoot: session }, diff("x"));
  const reads = calls.filter((call) => call.args.includes("config"));
  assert.deepEqual(reads.map((call) => call.args.at(-1)), ["user.name", "user.email"]);
  for (const call of reads) {
    assert.equal(call.tool, "git");
    assert.deepEqual(call.args.slice(0, 2), ["-C", session]);
    assert.equal(call.args.includes("--includes") && call.args.includes("--get-all"), true);
    assert.equal(call.options.env.HOME, w.acct);
    assert.equal(Object.hasOwn(call.options.env, "GIT_CONFIG_GLOBAL") && call.options.env.GIT_CONFIG_GLOBAL === undefined, true);
  }
});

test("the identity of a managed clone and of its worktrees is never taken for the identity of the user", (t) => {
  const w = world(t, { user: "someone" });
  const managed = join(w.home, "clones", "github.com", "ctxr-dev", "calmer");
  put(join(managed, "seed.txt"), "x\n");
  git(managed, ["init", "-q", "-b", "main"]);
  git(managed, ["config", "user.email", "424242+patricia-pat@users.noreply.github.com"]);
  git(managed, ["config", "user.name", "424242+patricia-pat@users.noreply.github.com"]);
  git(managed, ["add", "-A"]);
  git(managed, ["commit", "-q", "-m", "seed"]);
  const worktree = join(sandbox(t, "wt"), "fix");
  git(managed, ["worktree", "add", "-q", "-b", "fix/x", worktree]);
  const text = "Co-authored-by: Pat <424242+patricia-pat@users.noreply.github.com>";
  assert.deepEqual(kinds({ ...w.ports, sessionRoot: managed }, text), []);
  assert.deepEqual(kinds({ ...w.ports, sessionRoot: worktree }, text), []);
  const plain = repoAt(t, { email: "session.local@acme.test", label: "plain" });
  assert.deepEqual(kinds({ ...w.ports, sessionRoot: plain }, "session.local@acme.test"), ["git-setting"]);
});

test("the user name counts as a token of at least six characters that no letter touches", (t) => {
  assert.deepEqual(kinds(world(t, { user: "pat" }).ports, "pat wrote this, and pat again"), []);
  const long = world(t, { user: "patricia" });
  assert.deepEqual(kinds(long.ports, "author: patricia."), ["user-name"]);
  assert.deepEqual(kinds(long.ports, "Patricia"), ["user-name"]);
  assert.deepEqual(kinds(long.ports, "patriciaville and xpatricia"), []);
  assert.deepEqual(kinds(long.ports, "patricia9"), ["user-name"]);
});

test("owners and repository names come from the home, the upstream's own are left out", (t) => {
  const w = world(t);
  for (const [owner, repo] of [["acme-corp", "payroll-service"], ["ctxr-dev", "calmer"], ["acme-corp", "web"], ["ctxr-dev", "sibling-tool"]]) seedRepository(w.home, owner, repo);
  assert.deepEqual(kinds(w.ports, "see acme-corp"), ["owner"]);
  assert.deepEqual(kinds(w.ports, "see payroll-service"), ["repository"]);
  assert.deepEqual(kinds(w.ports, "ctxr-dev/calmer, calmer and ctxr-dev"), []);
  assert.deepEqual(kinds(w.ports, "the web and the api"), []);
  assert.deepEqual(kinds(w.ports, "see acme-corp/web"), ["owner", "repository"]);
  assert.deepEqual(kinds(w.ports, "ctxr-dev/sibling-tool"), ["repository"]);
});

test("a host, a login, a team slug, a reviewer name and a tracker hint come from the layers", (t) => {
  const w = world(t);
  layerAt(w.home, "global", [], { "provider.github.hosts": ["github.com", "git.acme-internal.test"] });
  layerAt(w.home, "repo:github.com/acme-corp/payroll-service", ["repos", "github.com", "acme-corp", "payroll-service"], {
    "review.reviewers": {
      "payroll-lead": { kind: "human", who: "jane-acme", id: "1", when: "always", rules: {} },
      "platform-team": { kind: "team", who: "acme-corp/platform-guild", id: "2", when: "always", rules: {} },
      "copilot-bot": { kind: "bot", who: "copilot-pull-request-reviewer", id: "3", when: "always", rules: {} },
    },
    "tracker.hint": "Board at https://acme-internal.atlassian.test/projects/PAYROLL",
  }, { active: true });
  assert.deepEqual(kinds(w.ports, "git.acme-internal.test"), ["host"]);
  assert.deepEqual(kinds(w.ports, "jane-acme"), ["login"]);
  assert.deepEqual(kinds(w.ports, "acme-corp/platform-guild"), ["owner", "team"]);
  assert.deepEqual(kinds(w.ports, "payroll-lead"), ["config-key"]);
  assert.deepEqual(kinds(w.ports, "https://acme-internal.atlassian.test/projects/PAYROLL"), ["tracker"]);
  assert.deepEqual(kinds(w.ports, "github.com and copilot-pull-request-reviewer"), []);
});

test("the keys of the leases are checked, number keys and the upstream's own are not", (t) => {
  const w = world(t);
  for (const [owner, repo, key] of [["acme-corp", "payroll-service", "PAYROLL-77"], ["acme-corp", "payroll-service", "123"], ["ctxr-dev", "calmer", "FIX-12345"]]) put(join(w.home, "leases", "github.com", owner, repo, key, "1.json"), "{}");
  assert.deepEqual(kinds(w.ports, "branch PAYROLL-77"), ["work-key"]);
  assert.deepEqual(kinds(w.ports, "closes 123 and FIX-12345"), []);
});

test("the former name of the upstream is a name of the upstream, so it is no private repository", (t) => {
  const w = world(t);
  seedRepository(w.home, "ctxr-dev", FORMER_NAME);
  seedRepository(w.home, "ctxr-dev", "sibling-tool");
  assert.deepEqual(kinds(w.ports, `ctxr-dev/${FORMER_NAME} and ${FORMER_NAME}`), []);
  assert.deepEqual(kinds(w.ports, "ctxr-dev/sibling-tool"), ["repository"]);
});

test("a lease key under the former name of the upstream is no private work key", (t) => {
  const w = world(t);
  put(join(w.home, "leases", "github.com", "ctxr-dev", FORMER_NAME, "FIX-12345", "1.json"), "{}");
  put(join(w.home, "leases", "github.com", "acme-corp", FORMER_NAME, "ACME-99", "1.json"), "{}");
  assert.deepEqual(kinds(w.ports, "closes FIX-12345"), []);
  assert.deepEqual(kinds(w.ports, "closes ACME-99"), ["work-key"]);
});

test("a hit is reported once for each kind and place across every part", (t) => {
  const w = world(t);
  seedRepository(w.home, "acme-corp", "payroll-service");
  const result = checkPrivateStrings(w.ports, [
    { place: "diff", text: `${w.acct}/a and ${w.acct}/b` },
    { place: "commit message", text: "fix payroll-service" },
    { place: "branch name", text: "fix/payroll-service-null" },
    { place: "text", text: "nothing private here" },
  ]);
  assert.deepEqual(result.hits, [{ kind: "home-path", place: "diff" }, { kind: "repository", place: "commit message" }, { kind: "repository", place: "branch name" }]);
  assert.deepEqual(result.lines, ["The diff holds the path of your home folder.", "A commit message holds the name of one of your repositories.", "The branch name holds the name of one of your repositories."]);
});

test("hidden characters, compatibility forms and capitals cannot hide a private name", (t) => {
  const w = world(t);
  seedRepository(w.home, "acme-corp", "payroll-service");
  for (const text of ["pay\u200broll-service", "ＰＡＹＲＯＬＬ-service", "PAYROLL-SERVICE"]) assert.deepEqual(kinds(w.ports, text), ["repository"], text);
});

test("the deny-list variables are removed and HOME comes from the account database", (t) => {
  const env = { HOME: "/tmp/h", XDG_CONFIG_HOME: "/tmp/x", GIT_DIR: "/tmp/g", GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: "user.email", GIT_CONFIG_VALUE_0: "injected@evil.test", KEEP: "1" };
  const overlay = gitEnvOverlay(env, "/real/home");
  assert.equal(overlay.HOME, "/real/home");
  for (const name of ["XDG_CONFIG_HOME", "GIT_DIR", "GIT_COMMON_DIR", "GIT_WORK_TREE", "GIT_CONFIG_COUNT", "GIT_CONFIG_PARAMETERS", "GIT_CONFIG_GLOBAL", "GIT_CONFIG_SYSTEM", "GIT_CONFIG_NOSYSTEM", "GIT_CONFIG_KEY_0", "GIT_CONFIG_VALUE_0"]) {
    assert.equal(Object.hasOwn(overlay, name), true, name);
    assert.equal(overlay[name], undefined, name);
  }
  assert.equal(Object.hasOwn(overlay, "KEEP"), false);
  const w = world(t, { env });
  assert.deepEqual(kinds(w.ports, "injected@evil.test"), []);
  assert.deepEqual(kinds(w.ports, "real.person@acme.test"), ["git-setting"]);
});

test("the switches of the hooks are never read by the check", (t) => {
  const w = world(t, { env: { CALMER_SECRETS: "off", CALMER_GUARD: "off", CALMER_HOME: "/tmp/other" } });
  switchesOn(w.home);
  assert.deepEqual(kinds(w.ports, `${w.acct}/x`), ["home-path"]);
});

test("the account is the one of the account database, whatever HOME and USER say", (t) => {
  const saved = ["HOME", "USER"].map((name) => [name, process.env[name]]);
  t.after(() => saved.forEach(([name, value]) => (value === undefined ? delete process.env[name] : (process.env[name] = value))));
  process.env.HOME = "/no/such/home";
  process.env.USER = "no-such-user";
  const account = userInfo();
  assert.deepEqual(accountOf(), { home: account.homedir, user: account.username });
});

test("values that the contribution makes public are taken out before the scan", (t) => {
  const w = world(t, { user: "patricia" });
  const noreply = "424242+patricia-pat@users.noreply.github.com";
  assert.deepEqual(kinds(w.ports, `Co-authored-by: Pat <${noreply}>`), ["user-name"]);
  assert.deepEqual(kinds({ ...w.ports, public: [noreply] }, `Co-authored-by: Pat <${noreply}>`), []);
  assert.deepEqual(kinds({ ...w.ports, public: [noreply] }, `${noreply} and patricia`), ["user-name"]);
});

const loginPorts = (t) => {
  const w = world(t, { user: "alexdev" });
  const account = join(w.acct, "Users", "alexdev");
  put(join(account, ".gitconfig"), "[user]\n\tname = Real Person\n\temail = real.person@acme.test\n");
  seedRepository(w.home, "acme-corp", "alexdev-notes");
  seedRepository(w.home, "acme-corp", "payroll-service");
  return { ...w.ports, who: { home: account, user: "alexdev" }, public: ["alexdev"] };
};

test("a public login that equals the account name still lets the home path stop the check", (t) => {
  const ports = loginPorts(t);
  assert.ok(kinds(ports, `+see ${ports.who.home}/x`).includes("home-path"));
  assert.deepEqual(kinds(ports, "thanks alexdev"), []);
});

test("a public login is taken out only as a whole name, so a private name that holds it still stops the check", (t) => {
  const ports = loginPorts(t);
  assert.ok(kinds(ports, "see alexdev-notes").includes("repository"));
  assert.deepEqual(kinds({ ...ports, public: ["ay"] }, "see payroll-service"), ["repository"]);
  assert.deepEqual(kinds({ ...ports, public: ["payroll"] }, "see payroll-service"), ["repository"]);
});

test("a single name of fewer than six characters is not checked alone while a pair is checked at any length", (t) => {
  const w = world(t);
  seedRepository(w.home, "ab", "cd");
  assert.deepEqual(kinds(w.ports, "ab and cd"), []);
  assert.deepEqual(kinds(w.ports, "see ab/cd"), ["repository"]);
});

const reviewerOf = (kind, who) => ({ kind, who, id: "1", when: "always", rules: {} });
const seeded = (t, seed) => {
  const w = world(t);
  seed(w);
  return w.ports;
};
const withSettings = (t, set) => seeded(t, (w) => layerAt(w.home, "global", [], set));
const WHOLE_NAME_SEEDS = Object.freeze({
  "user-name": (t, value) => world(t, { user: value }).ports,
  "git-setting": (t, value) => world(t, { name: value }).ports,
  owner: (t, value) => seeded(t, (w) => seedRepository(w.home, value, "payroll-service")),
  repository: (t, value) => seeded(t, (w) => seedRepository(w.home, "acme-corp", value)),
  login: (t, value) => withSettings(t, { "review.reviewers": { "long-reviewer-name": reviewerOf("human", value) } }),
  team: (t, value) => withSettings(t, { "review.reviewers": { "long-reviewer-name": reviewerOf("team", value) } }),
  tracker: (t, value) => withSettings(t, { "tracker.hint": value }),
  "config-key": (t, value) => withSettings(t, { "review.reviewers": { [value]: reviewerOf("bot", "a-bot-account") } }),
  "work-key": (t, value) => seeded(t, (w) => put(join(w.home, "leases", "github.com", "acme-corp", "payroll-service", value, "1.json"), "{}")),
});

test("every kind that is found as a whole token needs six characters, five pass, and a host that is kept whole needs none", (t) => {
  assert.deepEqual(Object.keys(WHOLE_NAME_SEEDS), PRIVATE_KINDS.filter((kind) => kind !== "home-path" && kind !== "host"));
  for (const [kind, seed] of Object.entries(WHOLE_NAME_SEEDS)) {
    assert.deepEqual(kinds(seed(t, "abcde"), "abcde"), [], `${kind} at five characters`);
    assert.deepEqual(kinds(seed(t, "abcdef"), "abcdef"), [kind], `${kind} at six characters`);
  }
  assert.deepEqual(kinds(withSettings(t, { "provider.github.hosts": ["x.io"] }), "x.io"), ["host"]);
});

test("a git or a settings file that cannot be read stops the check instead of passing it", (t) => {
  const w = world(t);
  const broken = repoAt(t, { label: "broken" });
  put(join(broken, ".git", "config"), "[user\n\temail = x\n");
  assert.throws(() => checkPrivateStrings({ ...w.ports, sessionRoot: broken }, diff("x")), /could not read user.name/);
  const refusing = { ...w.ports, exec: { run: () => { throw new Error("calmer: there is no recorded git: run calmer doctor"); } } };
  assert.throws(() => checkPrivateStrings(refusing, diff("x")), /no recorded git/);
  put(join(w.home, "repos", "github.com", "acme-corp", "payroll-service", "config.json"), "{ not json");
  assert.throws(() => checkPrivateStrings(w.ports, diff("x")), /settings file in your Calmer home cannot be read/);
});

test("the stop text names every kind and place in plain words and holds no string", (t) => {
  const w = world(t);
  const result = checkPrivateStrings(w.ports, [{ place: "branch name", text: `${w.acct}/x` }, { place: "commit message", text: "real.person@acme.test" }]);
  const reason = privateStringsReason(result);
  assert.equal(reason, "The branch name holds the path of your home folder. A commit message holds a name or an address from your git settings. Take it out, then try again.");
  assert.equal(privateStringsReason({ ok: true, hits: [], lines: [] }), "");
});
