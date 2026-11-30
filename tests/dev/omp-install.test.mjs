import assert from "node:assert/strict";
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, readlinkSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { test } from "node:test";
import { bufferIo } from "../tools/gate/cli.mjs";
import { DEV_COMMAND, main, ompRoot } from "../tools/dev/omp-install.mjs";
import { git, tempDir } from "../gate/helpers.mjs";

const COMMIT = "0123456789abcdef0123456789abcdef01234567";
const V1 = "github-dev-methodology@gdm";
const V1_SOURCE = "ctxr-dev/github-dev-methodology";
const NOT_SET_UP = "Calmer is not set up on this machine yet, and it does not write its home file from inside an agent: run npm run dev:calmer -- init in your own terminal once.";
const ROLLBACK = ["omp plugin uninstall calmer@calmer", "omp plugin marketplace remove calmer", "npm run dev:calmer -- config guard off", "npm run dev:calmer -- secrets off"];
const V1_CACHE = join("plugins", "cache", "plugins", "gdm___github-dev-methodology___1.0.1");
const LIST = "plugin list --json";

function put(path, text, mode = 0o644) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text, { mode });
}

function tree(dir) {
  const out = {};
  for (const rel of readdirSync(dir, { recursive: true })) {
    const stat = lstatSync(join(dir, rel));
    out[rel] = stat.isSymbolicLink() ? `-> ${readlinkSync(join(dir, rel))}` : stat.isDirectory() ? "dir" : readFileSync(join(dir, rel), "utf8");
  }
  return out;
}

function fakeOmp(root, failOn = []) {
  const calls = [];
  const markets = [];
  const plugins = [];
  const under = (...parts) => join(root, "plugins", ...parts);
  const drop = (list, keep) => list.splice(0, list.length, ...list.filter(keep));
  const flush = () => {
    put(join(root, "marketplaces.json"), JSON.stringify({ version: 1, marketplaces: markets }));
    put(under("installed_plugins.json"), JSON.stringify({ version: 2, plugins: Object.fromEntries(plugins.map((p) => [p.id, [p.entry]])) }));
    put(under("omp-plugins.lock.json"), "{}", 0o600);
  };
  const addMarket = (name, sourceUri) => {
    const catalogPath = under("cache", "marketplaces", name, "marketplace.json");
    markets.push({ name, sourceType: "local", sourceUri, catalogPath });
    put(catalogPath, `{"name":"${name}"}`);
    flush();
  };
  const install = (market, name, version = "2.0.0") => {
    const installPath = under("cache", "plugins", `${market}___${name}___${version}`);
    put(join(installPath, "package.json"), `{"name":"${name}","version":"${version}"}`);
    rmSync(under("node_modules", name), { force: true });
    mkdirSync(under("node_modules"), { recursive: true });
    symlinkSync(installPath, under("node_modules", name));
    drop(plugins, (p) => p.id !== `${name}@${market}`);
    plugins.push({ id: `${name}@${market}`, entry: { scope: "user", installPath, version, installedAt: "2026-11-30T20:00:00.000Z", lastUpdated: "2026-11-30T20:00:00.000Z" } });
    flush();
  };
  const reply = (ok, text) => ({ status: ok ? 0 : 1, stdout: ok ? text : "", stderr: ok ? "" : `✘ ${text}\n` });
  const run = (args) => {
    const line = args.join(" ");
    calls.push(line);
    const [, verb, sub, target] = args;
    const [name, market] = (sub ?? "").split("@");
    const known = markets.some((m) => m.name === target);
    const present = plugins.find((p) => p.id === sub);
    if (failOn.some((prefix) => line.startsWith(prefix))) return reply(false, `${line} failed`);
    if (line === LIST) return reply(true, JSON.stringify({ npm: [], marketplace: plugins.map((p) => ({ id: p.id, scope: "user", entries: [p.entry] })) }));
    if (verb === "marketplace" && sub === "add") addMarket("calmer", target);
    else if (verb === "marketplace" && sub === "update" && known) flush();
    else if (verb === "marketplace" && sub === "remove" && known) {
      drop(markets, (m) => m.name !== target);
      rmSync(under("cache", "marketplaces", target), { recursive: true, force: true });
      flush();
    } else if ((verb === "install" && !present && markets.some((m) => m.name === market)) || (verb === "upgrade" && present)) install(market, name);
    else if (verb === "uninstall" && present) {
      rmSync(present.entry.installPath, { recursive: true, force: true });
      rmSync(under("node_modules", name), { force: true });
      drop(plugins, (p) => p !== present);
      flush();
    } else return reply(false, `${line} is not possible here`);
    return reply(true, `ok ${line}\n`);
  };
  const seedV1 = () => {
    addMarket("gdm", V1_SOURCE);
    install("gdm", "github-dev-methodology", "1.0.1");
  };
  return { run, calls, seedV1, has: (id) => plugins.some((p) => p.id === id), markets: () => markets.map((m) => m.name) };
}

function world({ configured = true, packed = true, failOn = [], v1 = true, rootName = ".omp" } = {}) {
  const [account, home, repo] = ["account", "home", "repo"].map((name) => tempDir(`omp-${name}-`));
  git(repo, "init", "-q");
  git(repo, "config", "remote.origin.url", "https://github.com/ctxr-dev/omp-fixture.git");
  if (configured) writeFileSync(join(account, ".calmer.configured"), `${join(account, ".calmer")}\n`);
  const state = join(account, ".calmer", "repos", "github.com", "ctxr-dev", "omp-fixture");
  const boot = join(state, "bootstrap");
  if (packed) put(join(boot, "COMMIT"), `${COMMIT}\n`);
  const root = join(home, rootName);
  const omp = fakeOmp(root, failOn);
  if (v1) omp.seedV1();
  let tick = 0;
  const now = () => new Date(Date.UTC(2026, 10, 30, 20, 1, 2 + tick++, 345));
  const snaps = () => (existsSync(join(state, "snapshots")) ? readdirSync(join(state, "snapshots")).sort().map((name) => join(state, "snapshots", name)) : []);
  const go = async (argv = [], { env = {}, deps = {} } = {}) => {
    const io = bufferIo({ env: { GATE_ACCOUNT_HOME: account, HOME: home, PATH: "", ...env }, cwd: repo });
    const code = await main(argv, io, { ps: "/bin/ps", ancestor: () => null, stdinIsTTY: true, omp: omp.run, ompRoot: root, now, ...deps });
    return { code, out: io.stdout(), err: io.stderr() };
  };
  return { account, home, root, state, boot, omp, go, snaps };
}

for (const [argv, command] of [[[], DEV_COMMAND], [["--remove"], `${DEV_COMMAND} -- --remove`], [["--dry-run"], `${DEV_COMMAND} -- --dry-run`]]) {
  test(`under a client ancestor ${argv.join(" ") || "a plain run"} refuses with exit 4, prints the terminal command and installs nothing`, async () => {
    const w = world();
    const run = await w.go(argv, { deps: { ancestor: () => "omp" } });
    assert.equal(run.code, 4);
    assert.ok(run.err.includes(`dev:omp refuses to run: it runs under omp. Run it in your own terminal: ${command}`));
    assert.deepEqual([w.omp.calls, w.snaps()], [[], []]);
  });
}

test("an unreadable ancestry, a missing ps and a missing terminal are refused, and a client is named before the terminal check", async () => {
  const w = world();
  assert.match((await w.go([], { deps: { ancestor: () => "unknown" } })).err, /ancestry could not be read/);
  assert.equal((await w.go([], { deps: { ps: null } })).code, 1);
  const noTerminal = await w.go([], { deps: { stdinIsTTY: false } });
  assert.equal(noTerminal.code, 4);
  assert.ok(noTerminal.err.includes(`refuses to run: standard input is not a terminal. Run it in your own terminal: ${DEV_COMMAND}`));
  assert.match((await w.go([], { deps: { ancestor: () => "claude", stdinIsTTY: false } })).err, /it runs under claude/);
  assert.deepEqual(w.omp.calls, []);
});

test("an unknown flag, a positional word or a repeated flag is a usage error, even under a client", async () => {
  const w = world();
  for (const argv of [["--other"], ["install"], ["--remove", "--remove"]]) {
    const run = await w.go(argv, { deps: { ancestor: () => "claude" } });
    assert.equal(run.code, 64);
    assert.match(run.err, /^usage: node tests\/tools\/dev\/omp-install\.mjs \[--remove\] \[--dry-run\]/);
  }
});

test("an install refuses before it reads or writes anything while the sentinel is missing (copy item 77) or the packed copy holds no commit; --remove needs neither", async () => {
  const w = world({ configured: false });
  const run = await w.go();
  assert.deepEqual([run.code, run.err, w.omp.calls, w.snaps()], [4, `${NOT_SET_UP}\n`, [], []]);
  assert.equal((await w.go(["--remove"])).code, 0);
  for (const packed of [false, true]) {
    const bare = world({ packed });
    if (packed) put(join(bare.boot, "COMMIT"), "not-a-commit\n");
    const refused = await bare.go();
    assert.match(refused.err, /packed copy.*COMMIT.*npm run dev:bootstrap/);
    assert.deepEqual([refused.code, bare.omp.calls, bare.snaps()], [1, [], []]);
  }
});

test("the dry run prints the commands of item 13, runs no mutating command and writes only under snapshots, mirroring the OMP folder", async () => {
  const w = world();
  const before = { account: tree(w.account), home: tree(w.home) };
  const run = await w.go(["--dry-run"]);
  assert.equal(run.code, 0, run.err);
  for (const line of [`omp plugin marketplace add ${w.boot}`, "omp plugin install calmer@calmer", `omp plugin uninstall ${V1}`, "omp plugin marketplace remove gdm", ...ROLLBACK]) assert.ok(run.out.includes(`  ${line}\n`), line);
  assert.deepEqual(w.omp.calls, [LIST]);
  assert.deepEqual(tree(w.home), before.home);
  const after = tree(w.account);
  for (const [path, content] of Object.entries(before.account)) assert.equal(after[path], content, path);
  assert.ok(Object.keys(after).filter((path) => !(path in before.account)).every((path) => path.startsWith(".calmer/repos/github.com/ctxr-dev/omp-fixture/snapshots")));
  const mirror = join(w.snaps()[0], "before", ".omp");
  assert.equal(statSync(join(mirror, "plugins", "omp-plugins.lock.json")).mode & 0o777, 0o600);
  assert.ok(lstatSync(join(mirror, "plugins", "node_modules", "github-dev-methodology")).isSymbolicLink());
  assert.ok(["marketplaces.json", join("plugins", "cache", "marketplaces", "gdm", "marketplace.json")].every((file) => existsSync(join(mirror, file))));
  assert.equal(existsSync(join(w.snaps()[0], "after")), false);
});

test("the first install takes both snapshots, installs from the packed copy, removes v1, asks for a restart and repeats the rollback", async () => {
  const w = world();
  const run = await w.go();
  const [snap] = w.snaps();
  assert.equal(run.code, 0, run.err);
  assert.equal(basename(snap), "20261130T200102Z-omp");
  assert.deepEqual(w.omp.calls, [LIST, `plugin marketplace add ${w.boot}`, "plugin install calmer@calmer", `plugin uninstall ${V1}`, "plugin marketplace remove gdm", LIST]);
  assert.ok(w.omp.has("calmer@calmer") && !w.omp.has(V1) && w.omp.markets().join() === "calmer");
  const files = [join("before", ".omp", V1_CACHE), join("after", ".omp", "plugins", "cache", "plugins", "calmer___calmer___2.0.0"), join("after", ".omp", V1_CACHE)];
  assert.deepEqual(files.map((dir) => existsSync(join(snap, dir, "package.json"))), [true, true, false]);
  for (const line of [`packed copy: ${w.boot} (commit ${COMMIT})`, `snapshots: ${snap}`, ...ROLLBACK, `omp plugin marketplace add ${V1_SOURCE}`, `omp plugin install ${V1}`]) assert.ok(run.out.includes(line), line);
  for (const line of ROLLBACK) assert.ok(run.out.slice(run.out.indexOf("Restart your OMP session now so that the plugin loads")).includes(line), line);
});

for (const [failing, later] of [["plugin marketplace add", "plugin install"], ["plugin install calmer@calmer", "plugin uninstall"], [`plugin uninstall ${V1}`, "plugin marketplace remove gdm"]]) {
  test(`a failed ${failing} keeps the before snapshot, stops there, prints the rollback and exits 1`, async () => {
    const w = world({ failOn: [failing] });
    const run = await w.go();
    const [snap] = w.snaps();
    assert.equal(run.code, 1);
    assert.match(run.err, new RegExp(`omp ${failing}.*exit 1`));
    for (const line of [...ROLLBACK, join(snap, "before")]) assert.ok(run.err.includes(line), line);
    assert.ok(existsSync(join(snap, "before", ".omp", V1_CACHE, "package.json")));
    assert.equal(w.omp.calls.some((call) => call.startsWith(later)), false);
    assert.equal(existsSync(join(snap, "after")), false);
  });
}

test("an install that exits 0 but is not in the listing afterwards fails with the rollback and keeps both snapshots", async () => {
  const w = world();
  let first = null;
  const stale = (args) => {
    const reply = w.omp.run(args);
    return args.join(" ") === LIST ? (first ??= reply) : reply;
  };
  const run = await w.go([], { deps: { omp: stale } });
  assert.equal(run.code, 1);
  assert.match(run.err, /omp plugin list --json shows calmer@calmer missing, github-dev-methodology@gdm still installed/);
  for (const line of ROLLBACK) assert.ok(run.err.includes(line), line);
  assert.ok(existsSync(join(w.snaps()[0], "before")) && existsSync(join(w.snaps()[0], "after")));
});

test("the v1 removal runs once, at the first install: a later run upgrades with the explicit target and leaves a returned v1", async () => {
  const w = world();
  await w.go();
  w.omp.seedV1();
  w.omp.calls.length = 0;
  const run = await w.go();
  assert.equal(run.code, 0, run.err);
  assert.deepEqual(w.omp.calls, [LIST, "plugin marketplace update calmer", "plugin upgrade calmer@calmer", LIST]);
  assert.ok(w.omp.has(V1));
  assert.match(run.out, /v1 removal runs only at the first install/);
  const none = world({ v1: false });
  const first = await none.go();
  assert.deepEqual(none.omp.calls, [LIST, `plugin marketplace add ${none.boot}`, "plugin install calmer@calmer", LIST]);
  assert.match(first.out, /v1 \(github-dev-methodology@gdm\) is not installed in OMP: nothing to remove/);
});

test("a marketplace named calmer that is not the packed copy stops the install, and --remove leaves it alone", async () => {
  const w = world({ v1: false });
  w.omp.run(["plugin", "marketplace", "add", "/elsewhere/calmer"]);
  w.omp.calls.length = 0;
  const run = await w.go();
  assert.equal(run.code, 1);
  assert.match(run.err, /marketplace calmer comes from \/elsewhere\/calmer, not from the packed copy/);
  assert.equal((await w.go(["--remove"])).code, 0);
  assert.deepEqual([w.omp.calls, w.omp.markets()], [[LIST, LIST], ["calmer"]]);
});

test("--remove snapshots, uninstalls then removes the marketplace, leaves v1 alone and is a no-op the second time", async () => {
  const w = world();
  await w.go();
  w.omp.calls.length = 0;
  const run = await w.go(["--remove"]);
  assert.equal(run.code, 0, run.err);
  assert.deepEqual(w.omp.calls, [LIST, "plugin uninstall calmer@calmer", "plugin marketplace remove calmer", LIST]);
  assert.ok(existsSync(join(w.snaps()[1], "before")) && existsSync(join(w.snaps()[1], "after")));
  assert.match((await w.go(["--remove"])).out, /nothing to remove/);
  assert.equal(w.snaps().length, 2);
});

test("no credential file or database is ever copied into a snapshot, and what is left out is named", async () => {
  const w = world();
  for (const path of ["agent/agent.db", "agent/auth.json", "agent/config.yml", `${V1_CACHE}/.env`, `${V1_CACHE}/token.json`, join("plugins", "cache", "plugins", "other___tool___1", "secret.txt")]) put(join(w.root, path), "CANARY-SECRET\n");
  const run = await w.go();
  const copied = tree(w.snaps()[0]);
  assert.equal(run.code, 0, run.err);
  assert.ok(Object.keys(copied).some((path) => path.endsWith("gdm___github-dev-methodology___1.0.1/package.json")));
  assert.deepEqual([Object.keys(copied).filter((path) => /agent|\.env|secret|token|other___/.test(path)), Object.values(copied).filter((content) => content.includes("CANARY"))], [[], []]);
  assert.ok(run.out.includes(`left out of the snapshot (credential file name): ${join(w.root, V1_CACHE, ".env")}`));
});

test("the OMP state folder follows the measured rules for HOME, PI_CONFIG_DIR, PI_CODING_AGENT_DIR, profiles and XDG_DATA_HOME", () => {
  const home = tempDir("omp-roots-");
  const [xdg, elsewhere, agent] = [join(home, "xdg"), join(home, "elsewhere"), join(home, ".omp", "agent")];
  for (const path of [join(xdg, "omp", "profiles", "work"), elsewhere]) mkdirSync(path, { recursive: true });
  const cases = [
    [{}, ".omp"], [{ PI_CODING_AGENT_DIR: elsewhere }, ".omp"], [{ PI_CONFIG_DIR: ".omp-dev" }, ".omp-dev"],
    [{ OMP_PROFILE: "work" }, ".omp/profiles/work"], [{ PI_PROFILE: "work" }, ".omp/profiles/work"],
    [{ OMP_PROFILE: "", PI_PROFILE: "work" }, ".omp"], [{ OMP_PROFILE: "default" }, ".omp"], [{ XDG_DATA_HOME: join(home, "none") }, ".omp"],
    [{ XDG_DATA_HOME: xdg }, "xdg/omp"], [{ XDG_DATA_HOME: xdg, PI_CODING_AGENT_DIR: elsewhere }, ".omp"], [{ XDG_DATA_HOME: xdg, PI_CODING_AGENT_DIR: agent }, "xdg/omp"],
    [{ XDG_DATA_HOME: xdg, OMP_PROFILE: "work", PI_CODING_AGENT_DIR: elsewhere }, "xdg/omp/profiles/work"], [{ XDG_DATA_HOME: xdg, OMP_PROFILE: "other" }, ".omp/profiles/other"],
  ];
  for (const [env, expected] of cases) assert.equal(ompRoot({ HOME: home, ...env }), join(home, expected));
});

test("the script reads the OMP folder from HOME when none is injected, and stops when OMP keeps a plugin outside it", async () => {
  const w = world({ rootName: ".omp-dev" });
  await w.go(["--dry-run"], { env: { PI_CONFIG_DIR: ".omp-dev" }, deps: { ompRoot: undefined } });
  assert.ok(existsSync(join(w.snaps()[0], "before", ".omp-dev", "marketplaces.json")));
  const elsewhere = world();
  const run = await elsewhere.go([], { deps: { ompRoot: join(elsewhere.home, "elsewhere") } });
  assert.equal(run.code, 1);
  assert.match(run.err, /OMP keeps github-dev-methodology@gdm at .*, outside .*elsewhere/);
  assert.deepEqual([elsewhere.omp.calls, elsewhere.snaps()], [[LIST], []]);
});

test("an omp that cannot run, or a list that is not JSON, is an error before anything is written", async () => {
  const w = world();
  for (const answer of [{ status: null, stdout: "", stderr: "omp was not found on PATH" }, { status: 0, stdout: "not json", stderr: "" }]) {
    const run = await w.go([], { deps: { omp: () => answer } });
    assert.equal(run.code, 1);
    assert.match(run.err, /omp plugin list --json/);
    assert.deepEqual(w.snaps(), []);
  }
});
