import assert from "node:assert/strict";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { homeTree, stateFile } from "../../plugins/calmer/skills/calmer/scripts/core/paths.mjs";
import { captureRepo, freshInstallProblems, homeAllowlist, homeProblems, homeStateFiles, nameProblems, originRefProblems, pushRefspecProblems, readOrigin, repoProblems } from "../helpers/footprint.mjs";
import { createSandbox } from "../helpers/sandbox-env.mjs";

function repoWith(t) {
  const sandbox = createSandbox(t, { runPreflight: false });
  const repo = join(sandbox.root, "repo");
  mkdirSync(repo);
  sandbox.git(["init", "-q", "-b", "main", repo]);
  writeFileSync(join(repo, "a.txt"), "a");
  sandbox.git(["add", "-A"], { cwd: repo });
  sandbox.git(["commit", "-q", "-m", "one"], { cwd: repo });
  return { sandbox, repo, git: (args) => sandbox.git(args, { cwd: repo }) };
}

const put = (repo, name, text = "x") => {
  mkdirSync(dirname(join(repo, name)), { recursive: true });
  writeFileSync(join(repo, name), text);
};

test("a stray file outside the allowlist is caught and named, and a quiet run has no problem", (t) => {
  const { repo } = repoWith(t);
  const before = captureRepo(repo);
  assert.deepEqual(repoProblems(before, captureRepo(repo)), []);
  put(repo, "notes.txt");
  put(repo, ".git/hooks/pre-commit");
  put(repo, ".git/refs/calmerish/x");
  assert.deepEqual(repoProblems(before, captureRepo(repo)), [".git/hooks/pre-commit: outside the footprint allowlist", ".git/refs/calmerish: outside the footprint allowlist", ".git/refs/calmerish/x: outside the footprint allowlist", "notes.txt: outside the footprint allowlist"]);
});

test("worktree metadata, refs under refs/calmer and objects are inside the allowlist", (t) => {
  const { repo, git } = repoWith(t);
  const before = captureRepo(repo);
  git(["update-ref", "refs/calmer/pin", "HEAD"]);
  put(repo, ".git/worktrees/wt/HEAD");
  put(repo, ".git/objects/zz/stray");
  assert.deepEqual(repoProblems(before, captureRepo(repo)), []);
});

test("a config change passes only for worktree entries", (t) => {
  const { repo, git } = repoWith(t);
  const before = captureRepo(repo);
  git(["config", "extensions.worktreeConfig", "true"]);
  git(["config", "worktree.main.path", "/x"]);
  assert.deepEqual(repoProblems(before, captureRepo(repo)), []);
  git(["config", "remote.origin.url", "https://example.invalid/x.git"]);
  git(["config", "user.name", "Changed"]);
  const problems = repoProblems(before, captureRepo(repo));
  assert.ok(problems.includes('.git/config: [remote "origin"] url = https://example.invalid/x.git is not a worktree entry'));
  assert.ok(problems.includes(".git/config: [user] name = Changed is not a worktree entry"));
  assert.equal(problems.length, 4);
});

test("issue templates pass only after a yes and only as direct files of .github/ISSUE_TEMPLATE", (t) => {
  const { repo } = repoWith(t);
  const before = captureRepo(repo);
  put(repo, ".github/ISSUE_TEMPLATE/bug.yml");
  assert.ok(repoProblems(before, captureRepo(repo)).includes(".github/ISSUE_TEMPLATE/bug.yml: outside the footprint allowlist"));
  assert.deepEqual(repoProblems(before, captureRepo(repo), { templateConsent: true }), []);
  put(repo, ".github/workflows/ci.yml");
  put(repo, ".github/ISSUE_TEMPLATE/sub/x.yml");
  assert.deepEqual(repoProblems(before, captureRepo(repo), { templateConsent: true }), [".github/ISSUE_TEMPLATE/sub: outside the footprint allowlist", ".github/ISSUE_TEMPLATE/sub/x.yml: outside the footprint allowlist", ".github/workflows: outside the footprint allowlist", ".github/workflows/ci.yml: outside the footprint allowlist"]);
});

test("the home allowlist lists every entry of the home tree and every state file, and refuses a tree entry it does not know", () => {
  const home = "/h";
  const listed = homeAllowlist(home).map((entry) => entry.key).sort();
  assert.deepEqual(listed, Object.keys(homeTree(home)).sort());
  assert.deepEqual(homeStateFiles(home), ["state/switch.json", "state/tool-paths", "state/node-path"]);
  assert.equal(stateFile(home, "switch.json"), join(home, homeStateFiles(home)[0]));
  assert.throws(() => homeAllowlist(home, { ...homeTree(home), newThing: "/h/new-thing" }), /the home tree entry "newThing" is not in the allowlist/);
});

test("a file in the home outside the home tree is caught and named, and the known paths pass", (t) => {
  const { sandbox } = repoWith(t);
  const home = sandbox.calmerHome;
  for (const name of ["config.json", "state/switch.json", "previews/0123456789abcdef.json", "repos/github.com/o/r/x", "secrets.key"]) put(home, name);
  assert.deepEqual(homeProblems(home), []);
  put(home, "rogue.txt");
  put(home, "profiles-extra/x");
  assert.deepEqual(homeProblems(home).map((line) => line.split(":")[0]), ["profiles-extra", "profiles-extra/x", "rogue.txt"]);
});

test("a fresh install leaves the home, its state folder and the sentinel absent; each one that exists is named", (t) => {
  const sandbox = createSandbox(t, { configured: false, runPreflight: false });
  const paths = { calmerHome: sandbox.calmerHome, sentinel: sandbox.sentinel };
  assert.deepEqual(freshInstallProblems(paths), []);
  mkdirSync(join(sandbox.calmerHome, "state"), { recursive: true });
  writeFileSync(sandbox.sentinel, `${sandbox.calmerHome}\n`);
  assert.equal(freshInstallProblems(paths).length, 3);
  assert.match(freshInstallProblems(paths)[1], /its state folder exists/);
});

function pushedOrigin(t, branches, tags = []) {
  const { sandbox, repo, git } = repoWith(t);
  const origin = sandbox.addOrigin("acme/widgets");
  git(["remote", "add", "origin", origin.url]);
  for (const branch of branches) git(["push", "-q", "origin", `HEAD:refs/heads/${branch}`]);
  for (const tag of tags) {
    git(["tag", tag]);
    git(["push", "-q", "origin", `refs/tags/${tag}`]);
  }
  return { sandbox, repo, git, origin };
}

test("a pinned ref on the origin fails the check and a clean origin passes", (t) => {
  const { sandbox, git, origin } = pushedOrigin(t, ["main"]);
  assert.deepEqual(originRefProblems(readOrigin(sandbox.git, origin.path).refs), []);
  git(["push", "-q", "origin", "HEAD:refs/calmer/pin"]);
  assert.deepEqual(originRefProblems(readOrigin(sandbox.git, origin.path).refs), ["refs/calmer/pin: a ref under refs/calmer reached the origin"]);
});

test("a calmer name in a branch, tag, commit message, title, body, label or comment is found, whatever its case, and the printed local-only list is allowed", (t) => {
  const { sandbox, git, origin } = pushedOrigin(t, ["main", "fix/CALMER-1"], ["v1"]);
  writeFileSync(join(sandbox.root, "msg"), "subject\n\nCo-authored-by: Calmer <bot@example.invalid>\n");
  git(["commit", "-q", "--allow-empty", "-F", join(sandbox.root, "msg")]);
  git(["push", "-q", "origin", "HEAD:refs/heads/main"]);
  const requestLog = [
    { n: 1, method: "POST", body: { title: "Calmer plan", body: "text", labels: ["calmer:run"] }, graphql: null },
    { n: 2, method: "POST", body: { query: "mutation CalmerOp { x }", variables: { body: "a CALMER comment" } }, graphql: { variables: { body: "a CALMER comment" } } },
    { n: 3, method: "POST", body: { query: "mutation CalmerOnlyInTheQuery { x }", variables: {} }, graphql: { variables: {} } },
  ];
  const found = nameProblems({ ...readOrigin(sandbox.git, origin.path), requestLog });
  assert.deepEqual(found.map((line) => line.split(":")[0]), ["ref", "commit", "request #1", "request #1", "request #2"]);
  assert.ok(found.every((line) => line.endsWith("holds the name calmer")));
  assert.deepEqual(nameProblems({ ...readOrigin(sandbox.git, origin.path), requestLog, localOnly: ["refs/heads/fix/CALMER-1"] }).filter((line) => line.startsWith("ref:")), []);
  assert.deepEqual(nameProblems({ refs: [{ ref: "refs/heads/main" }], commits: ["fix: a bug"], requestLog: [{ n: 4, body: { title: "A bug" }, graphql: null }] }), []);
});

test("the calmer-prefixed branch makes the check fail on an origin that the default run left clean", (t) => {
  const { sandbox, git, origin } = pushedOrigin(t, ["main"]);
  assert.deepEqual(nameProblems(readOrigin(sandbox.git, origin.path)), []);
  git(["push", "-q", "origin", "HEAD:refs/heads/calmer/feature"]);
  assert.deepEqual(nameProblems(readOrigin(sandbox.git, origin.path)), ['ref: "refs/heads/calmer/feature" holds the name calmer']);
});

test("an origin with no commit reads as empty", (t) => {
  const { sandbox, origin } = pushedOrigin(t, []);
  assert.deepEqual(readOrigin(sandbox.git, origin.path), { refs: [], commits: [] });
});

function scriptSources() {
  const root = new URL("../../plugins/calmer/skills/calmer/scripts/", import.meta.url).pathname;
  return readdirSync(root, { recursive: true }).filter((name) => name.endsWith(".mjs")).map((name) => ({ file: name, text: readFileSync(join(root, name), "utf8") }));
}

test("no Calmer code path puts refs/calmer into a push refspec, and the check catches one", () => {
  assert.ok(scriptSources().length > 10);
  assert.deepEqual(pushRefspecProblems(scriptSources()), []);
  const planted = [
    { file: "a.mjs", text: 'git(["push", "origin", "refs/calmer/pin"]);\n' },
    { file: "b.mjs", text: 'const spec = `+refs/calmer/pin:refs/calmer/pin`;\n' },
    { file: "c.mjs", text: 'const ok = "refs/heads/main";\n' },
  ];
  assert.deepEqual(pushRefspecProblems(planted), ["a.mjs:1: a push refspec names refs/calmer", "b.mjs:1: a push refspec names refs/calmer"]);
});

test("the home allowlist knows the contrib directory that calmer contribute start creates", () => {
  const home = "/h";
  const listed = homeAllowlist(home, { ...homeTree(home), contrib: join(home, "contrib") });
  assert.deepEqual(listed.find((entry) => entry.key === "contrib"), { key: "contrib", path: "contrib", exact: false });
});
