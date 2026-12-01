import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { answers, exits, explained, ok } from "./lib/cli.mjs";
import { createWorld } from "./lib/world.mjs";

const SESSION = { CLAUDE_CODE_SESSION_ID: "sess-A" };
const TITLE = "Handle empty password at login";
const OWN_LINE = "Name the branch, the PR title and the description with your own rules; Calmer checks none of them.";
const PREVIEW_LABELS = ["all values", "no key", "no type", "very long title"];
const PREVIEW_LINE = /^(all values|no key|no type|very long title): (\S+) \((?:key \S+|no key)\)$/;
const MY_PATTERN = "<type>/<key>_<title:max30>";
const ASK_NOTE = "(Calmer will ask)";

const text = (result) => result.stdout + result.stderr;
const namingCheck = (world, repo, kind, ...flags) => ok(world.calmer(["naming", "check", kind, ...flags], { cwd: repo.dir }), `naming check ${kind} ${flags.join(" ")}`).stdout;
const own = answers(["Q3.4", "own"]);
const mine = answers(["Q3.4", "custom"], ["Q3.4.1", undefined, MY_PATTERN]);

function setUp(t) {
  const world = createWorld(t);
  const repo = world.repo("acme/widgets");
  return { world, repo };
}

function checkNames(world, check) {
  const found = check.split("\n").map((line) => PREVIEW_LINE.exec(line)).filter((match) => match !== null);
  for (const [, label, name] of found) exits(world.git(["check-ref-format", "--branch", name]), 0, `git check-ref-format --branch ${label}`);
  return found.map(([, label, name]) => ({ label, name }));
}

function namingCheckOf(world, repo) {
  const doctor = world.calmer(["doctor", "--json"], { cwd: repo.dir, timeout: 180_000 });
  return JSON.parse(doctor.stdout).data.checks.find((check) => check.id === "naming.branch");
}

test("the built-in previews give four branch names that git accepts, and no built-in text carries a Calmer name", (t) => {
  const { world, repo } = setUp(t);
  const branch = namingCheck(world, repo, "branch");
  const names = checkNames(world, branch);
  assert.deepEqual(names.map(({ label }) => label), PREVIEW_LABELS);
  assert.equal(names[0].name, "feat/ABC-123-handle-empty-password-at-login");
  assert.ok(names.every(({ name }) => Buffer.byteLength(name) <= 244), JSON.stringify(names));
  for (const kind of ["branch", "title", "body"]) assert.doesNotMatch(namingCheck(world, repo, kind).replaceAll(ASK_NOTE, ""), /calmer/i, `the built-in ${kind} previews`);
  const title = namingCheck(world, repo, "title");
  assert.match(title, /^all values: feat\(auth\): Handle empty password at login$/m);
  assert.match(title, /^no type: needs a value for: type \(Calmer will ask\)$/m);
  assert.match(namingCheck(world, repo, "body"), /^no key: ## Summary\n\nHandle empty password at login\n\n## How it was checked$/m);
  world.gh.assertNoCalls();
});

test("only the explicit prefix card starts a branch with calmer/, and its names pass git check-ref-format", (t) => {
  const { world, repo } = setUp(t);
  const cards = { calmer: [], "calmer-prefixed": [], custom: ["--template", MY_PATTERN] };
  for (const [option, extra] of Object.entries(cards)) {
    const names = checkNames(world, namingCheck(world, repo, "branch", "--option", option, ...extra));
    assert.ok(names.length >= 2, `${option}: ${JSON.stringify(names)}`);
    assert.deepEqual(names.filter(({ name }) => name.startsWith("calmer/")).length > 0, option === "calmer-prefixed", `${option}: ${JSON.stringify(names)}`);
    if (option === "calmer-prefixed") assert.ok(names.every(({ name }) => name.startsWith("calmer/")), JSON.stringify(names));
  }
  const rendered = ok(world.calmer(["naming", "render", "branch", "--option", "calmer-prefixed", "--key", "ABC-123", "--type", "feat", "--title", TITLE], { cwd: repo.dir }), "render prefixed").stdout.trim();
  assert.equal(rendered, "calmer/feat/ABC-123-handle-empty-password-at-login");
});

test("a pattern with an unknown name or two touching names is refused at init with nothing written, and a good one is stored and checked", (t) => {
  const { world, repo } = setUp(t);
  const layer = join(world.home, "repos", "github.com", "acme", "widgets", "config.json");
  const unknown = exits(world.calmer(["init", "--answers", answers(["Q3.4", "custom"], ["Q3.4.1", undefined, "<ticket>-<title>"])], { cwd: repo.dir }), 2, "an unknown name");
  assert.match(unknown.stdout, /Q3\.4: unknown name: ticket \(the names are key, type, scope, title, repo and user\)\nNothing was written\./);
  const touching = exits(world.calmer(["init", "--answers", answers(["Q3.4", "custom"], ["Q3.4.1", undefined, "<title><scope>"])], { cwd: repo.dir }), 2, "two touching names");
  assert.match(touching.stdout, /Q3\.4: <title> and <scope> touch; put text between them\nNothing was written\./);
  assert.equal(existsSync(layer), false);
  ok(world.calmer(["init", "--answers", mine], { cwd: repo.dir }), "init with my pattern");
  assert.deepEqual(explained(world, "naming.branch", repo.dir), { value: JSON.stringify({ mode: "template", template: MY_PATTERN }), source: "repo" });
  assert.deepEqual(namingCheckOf(world, repo), { id: "naming.branch", level: "ok", message: "branch pattern gives 4 good previews" });
});

test("the preview and the applied branch follow the user's own pattern", (t) => {
  const { world, repo } = setUp(t);
  ok(world.calmer(["init", "--answers", mine], { cwd: repo.dir }), "init with my pattern");
  const flags = ["--option", "custom", "--template", MY_PATTERN];
  const preview = namingCheck(world, repo, "branch", ...flags);
  const names = checkNames(world, preview);
  assert.deepEqual(names.map(({ label }) => label), ["all values", "very long title"]);
  assert.match(preview, /^no key: needs a value for: key \(Calmer will ask\)$/m);
  assert.match(preview, /^no type: needs a value for: type \(Calmer will ask\)$/m);
  const rendered = ok(world.calmer(["naming", "render", "branch", ...flags, "--key", "ABC-123", "--type", "feat", "--title", TITLE], { cwd: repo.dir }), "render").stdout.trim();
  assert.equal(rendered, names[0].name);
  assert.match(rendered, /^feat\/ABC-123_[a-z0-9-]{1,30}$/);
  const found = ok(world.calmer(["naming", "find-key", rendered], { cwd: repo.dir }), "find-key");
  assert.equal(found.stdout.trim(), "key ABC-123 (a hint only)");
  const worked = ok(world.calmer(["work", "ABC-123", "--branch", rendered], { cwd: repo.dir, extra: SESSION }), "work with the rendered name");
  assert.match(worked.stdout, new RegExp(`^branch: ${rendered}$`, "m"));
  assert.match(ok(world.calmer(["worktrees", "list"], { cwd: repo.dir }), "worktrees list").stdout, new RegExp(`ABC-123 held ${rendered} `));
  world.gh.assertNoCalls();
});

test("a branch change to own mode switches only the branch text and every name check stops", (t) => {
  const { world, repo } = setUp(t);
  const effective = () => ["branch", "title", "body"].map((kind) => explained(world, `naming.${kind}`, repo.dir));
  const template = { value: '{"mode":"template"}', source: "default" };
  assert.deepEqual(effective(), [template, template, template]);
  ok(world.calmer(["init", "--answers", own], { cwd: repo.dir }), "init own");
  assert.deepEqual(effective(), [{ value: '{"mode":"own"}', source: "repo" }, template, template]);
  const render = ok(world.calmer(["naming", "render", "branch", "--option", "own", "--key", "ABC-123", "--title", TITLE, "--json"], { cwd: repo.dir }), "render in own mode");
  assert.deepEqual(JSON.parse(render.stdout).data, { mode: "own", text: null });
  assert.equal(namingCheck(world, repo, "branch", "--option", "own"), "");
  const check = namingCheckOf(world, repo);
  assert.equal(check.id, "naming.branch");
  assert.match(check.message, /^branch names follow your own rules, so Calmer checks none/);
  assert.match(namingCheck(world, repo, "title"), /^all values: feat\(auth\): Handle empty password at login$/m);
  ok(world.calmer(["init", "--answers", answers(["Q3.4", "inherit"])], { cwd: repo.dir }), "use the place above again");
  assert.deepEqual(effective(), [template, template, template]);
});

test("own mode opens a detached locked worktree named by the key, accepts any branch the agent picks and records it", (t) => {
  const { world, repo } = setUp(t);
  ok(world.calmer(["init", "--answers", own], { cwd: repo.dir }), "init own");
  const opened = ok(world.calmer(["work", "ABC-123"], { cwd: repo.dir, extra: SESSION }), "work in own mode");
  const folder = join(world.home, "worktrees", "github.com", "acme", "widgets", "ABC-123");
  assert.ok(opened.stdout.includes(`worktree: ${folder}`), opened.stdout);
  assert.ok(opened.stdout.includes(`Work key: ABC-123. ${OWN_LINE}`), opened.stdout);
  assert.doesNotMatch(opened.stdout, /^branch: /m);
  const porcelain = world.gitOk(["worktree", "list", "--porcelain"], { cwd: repo.dir });
  assert.match(porcelain, new RegExp(`worktree ${folder}\\nHEAD [0-9a-f]{40}\\ndetached\\nlocked calmer key=ABC-123`));
  const listed = ok(world.calmer(["worktrees", "list"], { cwd: repo.dir }), "worktrees list").stdout;
  assert.ok(listed.includes(`ABC-123 held (detached) ${folder} epoch 2`), listed);
  const picked = "Fix_THE-login/WIP";
  world.gitOk(["switch", "-c", picked], { cwd: folder });
  const changed = ok(world.calmer(["worktrees", "list"], { cwd: repo.dir }), "worktrees list after the branch change").stdout;
  assert.ok(changed.includes(`ABC-123 held ${picked} ${folder} epoch 3`), changed);
  assert.match(changed, /^alert: ABC-123: branch changed: \(detached\) to Fix_THE-login\/WIP$/m);
  const again = ok(world.calmer(["work", "ABC-123"], { cwd: repo.dir, extra: SESSION }), "work again");
  assert.ok(again.stdout.includes(`Work key: ABC-123. ${OWN_LINE}`), again.stdout);
  const released = ok(world.calmer(["release", "ABC-123"], { cwd: repo.dir, extra: SESSION }), "release");
  assert.match(released.stdout, /released ABC-123 and unlocked its worktree/);
  assert.match(ok(world.calmer(["worktrees", "list"], { cwd: repo.dir }), "worktrees list after release").stdout, new RegExp(`ABC-123 released ${picked} `));
  world.gh.assertNoCalls();
});

test("own mode without a key names the folder with a short slug and a 4-character suffix and holds no lease", (t) => {
  const { world, repo } = setUp(t);
  ok(world.calmer(["init", "--answers", own], { cwd: repo.dir }), "init own");
  const opened = ok(world.calmer(["work"], { cwd: repo.dir, extra: SESSION }), "keyless work");
  const folder = /^worktree: (.+)$/m.exec(opened.stdout)[1];
  assert.match(folder, /\/worktrees\/github\.com\/acme\/widgets\/work-[a-z0-9]{4}$/);
  assert.match(opened.stdout, /no lease: this worktree has no work key/);
  assert.ok(opened.stdout.includes(OWN_LINE), opened.stdout);
  assert.match(world.gitOk(["worktree", "list", "--porcelain"], { cwd: repo.dir }), new RegExp(`worktree ${folder}\\nHEAD [0-9a-f]{40}\\ndetached\\nlocked calmer$`));
  assert.equal(existsSync(join(world.home, "leases")) ? readdirSync(join(world.home, "leases", "github.com", "acme", "widgets")).length : 0, 0);
  world.gh.assertNoCalls();
});

test("in template mode work without a key is refused and says a key is needed", (t) => {
  const { world, repo } = setUp(t);
  ok(world.calmer(["init", "--answers", answers()], { cwd: repo.dir }), "init");
  const refused = exits(world.calmer(["work"], { cwd: repo.dir, extra: SESSION }), 2, "keyless work in template mode");
  assert.match(text(refused), /a work key is needed unless your own rules name the branch/);
});
