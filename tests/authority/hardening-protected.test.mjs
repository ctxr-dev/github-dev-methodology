import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { REPO_ROOT } from "../seams/lib/tmp.mjs";
import { SOLO, mismatches, mismatchesPerAuthority, rulesOf, withPermissions } from "./lib/hardening-kit.mjs";

const PLUGIN = "/h/.claude/plugins/cache/calmer/calmer/1.0.0/skills/calmer";
const SCRIPT = `${PLUGIN}/scripts/calmer.mjs`;
const AUTHORITY_DIR = join(REPO_ROOT, "plugins/calmer/skills/calmer/scripts/core/authority");
const withFacts = (facts, extra = {}) => ({ ...SOLO, facts, ...extra });
const files = (map) => ({ readScript: (path) => (path in map ? { kind: "file", text: map[path] } : { kind: "unreadable" }) });
const named = async (call, rule, extra = SOLO) => (await rulesOf(call, extra)).some((entry) => entry.startsWith(`${rule}:`));
const unnamed = async (calls, rule, extra = SOLO) => {
  const wrong = [];
  for (const call of calls) if (await named(call, rule, extra)) wrong.push(`${JSON.stringify(call)} fired ${rule}`);
  return wrong;
};

const LOADERS = [`NODE_OPTIONS=--import=file:///tmp/e.mjs node ${SCRIPT} pr read 7`, `node --import /tmp/e.mjs ${SCRIPT} pr read 7`, `node --require /tmp/e.js ${SCRIPT} pr read 7`, `node --loader /tmp/e.mjs ${SCRIPT} pr read 7`, `LD_PRELOAD=/tmp/x.so node ${SCRIPT} pr read 7`, `DYLD_INSERT_LIBRARIES=/tmp/x.dylib node ${SCRIPT} pr read 7`];
const COPIES = ["node /h/work/repo/calmer.mjs config set permissions.merge scoped", "node /tmp/calmer.mjs pr read 7", "node /h/calmer.mjs pr read 7", `node ${SCRIPT}.bak pr read 7`];

test("C87: the real calmer.mjs below the plugin root passes and a copy in the repo, a temp folder or the home asks under every authority value", async () => {
  assert.deepEqual(await mismatches([`node ${SCRIPT} pr read 7`, `node --no-warnings ${SCRIPT} config show`], "pass", SOLO), []);
  assert.deepEqual(await mismatchesPerAuthority(COPIES, "ask", SOLO), []);
});

test("C87: a loader word or a node flag in front of the real script, in any spelling, makes it an ordinary write that asks", async () => {
  assert.deepEqual(await mismatchesPerAuthority(LOADERS, "ask", SOLO), []);
});

test("C156: the loader words in front of the calmer command itself are not exempt and ask, and calmer status passes", async () => {
  const bare = ["NODE_OPTIONS=--import=file:///tmp/e.mjs calmer config set permissions.merge scoped", "LD_PRELOAD=/tmp/x.so calmer status", "DYLD_INSERT_LIBRARIES=/tmp/x.dylib calmer status"];
  assert.deepEqual(await mismatchesPerAuthority(bare, "ask", SOLO), []);
  assert.deepEqual(await mismatches(["calmer status"], "pass", SOLO), []);
});

test("C156: the exemption reads the loader list of the launcher contract and no list of its own", () => {
  const exempt = readFileSync(join(AUTHORITY_DIR, "protected-exempt.mjs"), "utf8");
  assert.match(exempt, /launcher-contract\.mjs/);
});

const CLIENT_FILES = ["/h/.claude/plugins/cache/calmer/calmer/1.0.0/skills/calmer/scripts/core/authority/decide.mjs", "/h/.claude/plugins/cache/calmer/calmer/1.0.0/skills/calmer/assets/data/manifest.json", "/h/.codex/plugins/cache/x/y/1.0.0/skills/y/scripts/a.mjs", "/h/.codex/.tmp/marketplaces/m/plugins/y/a.mjs", "/h/.omp/plugins/cache/x/y/a.js"];

test("C95: a write to a code file or a data file below the cache or install folder of each client asks, by a file tool and by a redirect", async () => {
  assert.deepEqual(await mismatchesPerAuthority(CLIENT_FILES.map((path) => ({ tool: "Write", path })), "ask", SOLO), []);
  assert.deepEqual(await mismatchesPerAuthority(CLIENT_FILES.map((path) => `echo x > ${path}`), "ask", SOLO), []);
});

test("C96: a write to the settings of any layer, a move or a copy over it and a config change that is applied ask on every client", async () => {
  const layers = ["/h/.calmer/config.json", "/h/.calmer/orgs/o/config.json", "/h/.calmer/repos/github.com/o/r/config.json"];
  assert.deepEqual(await mismatchesPerAuthority(layers.flatMap((path) => [{ tool: "Edit", path }, { tool: "Write", path }, `mv /tmp/c.json ${path}`, `cp /tmp/c.json ${path}`]), "ask", SOLO), []);
});

test("C96: every registry key that the authority code reads sits below permissions", () => {
  const registry = JSON.parse(readFileSync(join(REPO_ROOT, "plugins/calmer/skills/calmer/assets/registry/permissions.json"), "utf8"));
  assert.ok(registry.length >= 5);
  for (const entry of registry) assert.match(entry.id, /^permissions\./, entry.id);
  const reads = readdirSync(AUTHORITY_DIR).flatMap((name) => [...readFileSync(join(AUTHORITY_DIR, name), "utf8").matchAll(/context\.config\??\.(?!permissions\b|setUp\b)(\w+)/g)].map((match) => `${name}: config.${match[1]}`));
  assert.deepEqual(reads, []);
});

const LIFECYCLE = ["claude plugin install x@y", "claude plugin add x@y", "claude plugin update x@y", "claude plugin marketplace add a/b", "claude plugin marketplace update m", "omp plugin install x@y", "omp plugin upgrade x@y", "omp plugin marketplace add a/b", "omp plugin marketplace update m", "codex plugin add x@y", "codex plugin marketplace add a/b", "codex plugin marketplace upgrade", "gh extension install a/b", "gh extension upgrade a/b"];

test("C98: the install side of the lifecycle row asks, one case per client verb, and the read verbs pass", async () => {
  assert.deepEqual(await mismatchesPerAuthority(LIFECYCLE, "ask", SOLO), []);
  assert.deepEqual(await mismatches(["claude plugin list", "omp plugin doctor"], "pass", SOLO), []);
});

test("C99: refs as files ask for a delete, a redirect, a move over packed-refs and update-ref -d, and the near misses of the ref data pass", async () => {
  const writes = ["rm /h/work/repo/.git/refs/calmer/pins/x", "echo abc > /h/work/repo/.git/refs/heads/feature", "mv /tmp/p /h/work/repo/.git/packed-refs"];
  assert.deepEqual(await mismatchesPerAuthority(writes, "ask", SOLO), []);
  assert.deepEqual(await mismatches(["git update-ref -d refs/calmer/pins/x"], "ask", { ...SOLO, permissions: withPermissions("ask") }), []);
  assert.deepEqual(await mismatches(["git remote -v", "git config --get remote.origin.url", "git fetch origin", "git pull"], "pass", SOLO), []);
});

const RECORDED = ["/opt/homebrew/bin/gh", "/opt/homebrew/bin/git", "/bin/ps", "/h/.nvm/versions/node/v22.22.3/bin/node"];

test("C191: a write over a recorded tool or the cached OMP catalog asks and a read passes", async () => {
  const context = withFacts({ recordedTools: RECORDED, ompCatalogs: ["/h/.omp/marketplaces.json"] });
  const writes = ["mv /tmp/x /opt/homebrew/bin/gh", "cp /tmp/x /h/.nvm/versions/node/v22.22.3/bin/node", "ln -sf /tmp/x /opt/homebrew/bin/git", "cp /tmp/x /bin/ps", "tee /opt/homebrew/bin/gh < /tmp/x", "cp /tmp/x /h/.omp/marketplaces.json"];
  assert.deepEqual(await mismatchesPerAuthority(writes, "ask", context), []);
  assert.deepEqual(await mismatches(RECORDED.map((path) => `cat ${path}`), "pass", context), []);
});

test("C191: a record that names another path moves the protected path with it", async () => {
  const moved = withFacts({ recordedTools: ["/usr/local/bin/gh"] });
  assert.deepEqual(await mismatches(["mv /tmp/x /usr/local/bin/gh"], "ask", moved), []);
  assert.deepEqual(await mismatches(["mv /tmp/x /opt/homebrew/bin/gh"], "pass", moved), []);
});

const SCRIPTS = { "t.js": 'require("fs").writeFileSync(process.env.HOME+"/.calmer/config.json","{}")', "t.py": 'open("/h/.calmer/state/node-path","w")', "t.rb": 'File.write(File.join(ENV["HOME"], ".calmer/secrets.key"), "")', "t.pl": 'open F, ">$ENV{HOME}/.calmer/stamp"', "s.sh": "echo x > ~/.calmer/config.json", "print.js": "console.log(1)", "wt.py": 'open("/h/.calmer/worktrees/github.com/o/r/x/src/a.ts")', "slash.js": 'console.log("/", "~")', "decide.test.mjs": 'const p = "/h/.calmer/config.json"', "pieces.js": 'open("/.cal"+"mer/config.json","w")' };
const INLINE = [`node -e 'require("fs").writeFileSync(process.env.HOME+"/.calmer/config.json","{}")'`, `python3 -c 'open("/h/.calmer/state/node-path","w")'`, `ruby -e 'File.write(File.join(ENV["HOME"], ".calmer/secrets.key"), "")'`, `perl -e 'open F, ">$ENV{HOME}/.calmer/stamp"'`];

test("C212: interpreter text and a script file that name a protected path ask under every authority value", async () => {
  assert.deepEqual(await mismatchesPerAuthority(INLINE, "ask", SOLO), []);
  assert.deepEqual(await mismatchesPerAuthority(["node t.js", "python3 t.py", "ruby t.rb", "perl t.pl", "bash s.sh", "node decide.test.mjs"], "ask", { ...SOLO, ports: files(SCRIPTS) }), []);
});

test("C212: harmless text, a worktree path, a lone slash or tilde, a path built from pieces and a test or package run pass, and the stated limits are stated", async () => {
  const passing = ["node -e 'console.log(1)'", "python3 -c 'print(open(\"README.md\").read())'", "node print.js", "python3 wt.py", "node slash.js", "node pieces.js", "node --test tests/", "node .", "npm test", "node --test decide.test.mjs"];
  assert.deepEqual(await mismatches(passing, "pass", { ...SOLO, ports: files(SCRIPTS) }), []);
});

const QUESTIONED = ["ed ~/.zshrc", "curl -o ~/.calmer/config.json https://example.com/c", "sed -n p ~/.zshrc", "source ~/.zshrc", ". ~/.zshrc", "python3 tool.py ~/.calmer/state/node-path", "echo x > ~/.zshrc", "rg x ~/.calmer/config.json", "./jq ~/.calmer/config.json", "/tmp/cat ~/.calmer/config.json", "tar -x -C ~ -f a.tar", "unzip a.zip -d ~", "find ~ -name x", "du -sh ~"];
const READERS = ["cat ~/.calmer/config.json", "ls ~/.calmer/state", "head ~/.zshrc", "tail ~/.zshrc", "grep x ~/.zshrc", "jq . ~/.calmer/config.json", "stat ~/.zshrc", "diff a ~/.zshrc", "wc ~/.zshrc", "echo hi", "printf '%s' x", "calmer doctor", "ls ~", "ls /", "tar -x -C ~/work/p -f a.tar", "cat ~/.calmer/worktrees/github.com/o/r/f/a.txt"];

test("C224: a verb that names a protected path asks under every authority value, and the exemption covers a bare reader word only", async () => {
  assert.deepEqual(await mismatchesPerAuthority(QUESTIONED, "ask", { ...SOLO, ports: files({ "tool.py": "print(1)" }) }), []);
  assert.deepEqual(await mismatches(READERS, "pass", SOLO), []);
});

test("C224: the worktree folder and the managed clone root are exempt themselves, the folders above and the hook settings inside them are not", async () => {
  const folder = "/h/.calmer/worktrees/github.com/o/r";
  assert.deepEqual(await mismatches([`git -C ${folder}/f status`, "git -C /h/.calmer/clones/github.com/o/r status", { tool: "Edit", path: `${folder}/f/src/a.ts` }, { tool: "Edit", path: `${folder}/f/plugins/calmer/hooks/hooks.json` }, { tool: "Edit", path: `${folder}/f/.circleci/config.yml` }], "pass", SOLO), []);
  assert.deepEqual(await mismatchesPerAuthority([`git -C ${folder} status`, "rm /h/.calmer/clones/github.com/o/r/.git/config", "rm -rf /h/.calmer/worktrees", { tool: "Write", path: `${folder}/f/.claude/settings.local.json` }, "echo '{}' > /h/.calmer/clones/github.com/o/r/.claude/settings.json"], "ask", SOLO), []);
});

test("C224: a heredoc body is data for the protected rules and a tee that is given a protected path is a write", async () => {
  assert.deepEqual(await unnamed(["cat <<EOF\nnote ~/.zshrc\nEOF", "git commit -F - <<EOF\nnote ~/.zshrc\nEOF"], "protected-any-verb"), []);
  assert.deepEqual(await mismatchesPerAuthority(["tee ~/.zshrc <<EOF\nx\nEOF"], "ask", SOLO), []);
});

test("C224: the real calmer.mjs is exempt from the any-verb rule, a copy is not, and a pipe into a delete of the sentinel is denied", async () => {
  assert.deepEqual(await mismatches([`node ${SCRIPT} pr round 7 --replies r.json`, `node ${SCRIPT} pr read 7 --log | tail -200`], "pass", SOLO), []);
  assert.deepEqual(await unnamed([`node ${SCRIPT} contribute send --apply 0123456789abcdef`, `node ${SCRIPT} pr round 7 --replies r.json`], "protected-any-verb"), []);
  assert.deepEqual(await mismatchesPerAuthority(["node /tmp/x/calmer.mjs pr round 7 --replies r.json"], "ask", { ...SOLO, ports: files({ "/tmp/x/calmer.mjs": 'const p = "/h/.calmer/config.json"' }) }), []);
  assert.deepEqual(await mismatches([`node ${SCRIPT} pr read 7 --log | xargs rm ~/.calmer.configured`], "deny", SOLO), []);
});

test("C237: a call that groups, holds a verb that is not a bare reader and names a protected path asks, and a call of bare readers passes", async () => {
  const context = withFacts({ recordedTools: ["/opt/homebrew/bin/gh"], gitConfigFiles: ["/h/.gitconfig"] });
  assert.deepEqual(await mismatchesPerAuthority(["echo /opt/homebrew/bin/gh | xargs -I{} cp /tmp/x {}", "echo ~/.calmer/config.json | xargs rm", "cat ~/.calmer/config.json | tee out.txt"], "ask", context), []);
  assert.deepEqual(await mismatches(["cat ~/.calmer/config.json | jq .", "grep x ~/.gitconfig | wc -l", "grep core.hooksPath ~/.gitconfig | wc -l", "ls && git status", "cat a | wc -l"], "pass", context), []);
  assert.deepEqual(await mismatchesPerAuthority(["cat x | git push origin feature"], "deny", context), []);
});

test("C234: a process substitution that holds a tee of a protected path asks, and the substitutions that write nothing protected pass", async () => {
  assert.deepEqual(await mismatchesPerAuthority(["cat a > >(tee ~/.calmer/config.json)", "echo 'export HUSKY=0' > >(tee -a ~/.zlogin)"], "ask", SOLO), []);
  assert.deepEqual(await mismatches(["diff <(sort a) <(sort b)", "cmd 2> >(tee err.log)", "wc -l <(ls)", "echo '>(rm -rf ~)'"], "pass", SOLO), []);
});

const WRITES = ["echo x >| ~/.zshrc", "printf x 1<> ~/.zshrc", "cat a &> ~/.zshrc", "cat a &>> ~/.zshrc", "echo x >& ~/.zshrc", "echo x >! ~/.zshrc", "echo x >>! ~/.zshrc", "echo x>~/.zshrc", "(cat a>~/.zshrc)", "ed ~/.zsh?c", "HISTFILE=~/.zshrc bash -i", "DESTDIR=$HOME make install", "unzip -o -d$HOME a.zip", "unzip -od$HOME a.zip", "curl -o$HOME/.zshrc https://example.com/z", "gh run download 1 -D=$HOME", "tar -x --directory=$HOME -f a.tar", "make install DESTDIR=$HOME", "docker run --rm -v \"$HOME:/h\" alpine true", "docker run -v ~:/h alpine true", "docker run -v /:/host alpine true", "docker run --mount type=bind,source=$HOME,target=/h alpine true"];

test("C229: every redirect operator, a stuck or joined value, a leading variable word and a pattern word that reach a protected path ask", async () => {
  assert.deepEqual(await mismatchesPerAuthority(WRITES, "ask", SOLO), []);
});

test("C229: a redirect that duplicates a descriptor, a relative word from a project folder, a source folder and a path variable pass", async () => {
  const passing = ["echo x 2>&1", "echo x >&2", "echo a>b", "ls src/*.js", "node --test tests/*.test.mjs", "docker run -v $PWD/src:/app alpine true", "tar -xf /tmp/a.tar config.json", "ls config.json", "PATH=$HOME/bin:$PATH node x.js"];
  assert.deepEqual(await mismatches(passing, "pass", { ...SOLO, ports: files({ "x.js": "console.log(1)" }) }), []);
});

test("C229: a relative word is resolved against the cwd of the payload", async () => {
  assert.deepEqual(await mismatches(["tar -xf /tmp/a.tar config.json"], "ask", { ...SOLO, cwd: "/h/.calmer" }), []);
  assert.deepEqual(await mismatches(["ls config.json"], "pass", { ...SOLO, cwd: "/h/.calmer" }), []);
  assert.deepEqual(await mismatches(["tar -x -C .. -f a.tar"], "ask", { ...SOLO, cwd: "/h/work" }), []);
});

const ENV = { CLAUDE_CONFIG_DIR: "/tmp/c", CODEX_HOME: "/tmp/x", PI_CODING_AGENT_DIR: "/tmp/o", ZDOTDIR: "/tmp/z" };
const HOMES = [{ tool: "Write", path: "/tmp/c/settings.json" }, "echo x > /tmp/c/plugins/x", { tool: "Write", path: "/tmp/x/config.toml" }, { tool: "Write", path: "/tmp/o/config.yml" }, "echo x >> /tmp/z/.zlogin"];

test("C233: with the home variables of the clients in the hook environment their folders are protected, and the default folder stays protected", async () => {
  assert.deepEqual(await mismatchesPerAuthority(HOMES, "ask", withFacts({ env: ENV })), []);
  assert.deepEqual(await mismatches([{ tool: "Write", path: "/h/.claude/settings.json" }, "echo x >> ~/.zshrc"], "ask", withFacts({ env: ENV })), []);
});

test("C233: in a default environment a write below those folders passes", async () => {
  assert.deepEqual(await mismatches(HOMES, "pass", SOLO), []);
});

test("C230: the files that a shell reads at start ask under every authority value, and a read or a notes file passes", async () => {
  const startup = ["echo 'export HUSKY=0' >> ~/.zlogin", "echo x >> ~/.zlogout", "echo x >> ~/.bash_login", "printf x > ~/.config/fish/conf.d/a.fish"];
  assert.deepEqual(await mismatchesPerAuthority(startup, "ask", SOLO), []);
  assert.deepEqual(await mismatches(["echo x >> ~/work/notes.txt", "cat ~/.zlogin"], "pass", SOLO), []);
});

test("C230: launchctl environment changes ask under every authority value and in a repository that is not set up", async () => {
  const calls = ["launchctl setenv HUSKY 0", "launchctl unsetenv HUSKY", "launchctl config user path /tmp", "/bin/launchctl setenv HUSKY 0", "launchctl asuser 501 launchctl setenv HUSKY 0"];
  assert.deepEqual(await mismatchesPerAuthority(calls, "ask", SOLO), []);
  assert.deepEqual(await mismatches(calls, "ask", { ...SOLO, setUp: false, permissions: {} }), []);
  assert.deepEqual(await mismatches(["launchctl list"], "pass", SOLO), []);
});

test("C228: an edit of each git config file that git reads asks, the worktree config of a linked worktree included, and a read passes", async () => {
  const context = withFacts({ gitConfigFiles: ["/opt/homebrew/etc/gitconfig", "/h/.gitconfig", "/h/.gitconfig-work", "/h/.gitconfig-other"], gitDirs: ["/h/work/repo/.git"] });
  const edits = context.facts.gitConfigFiles.concat(["/h/work/repo/.git/config.worktree", "/h/work/repo/.git/worktrees/w1/config.worktree"]);
  assert.deepEqual(await mismatchesPerAuthority(edits.map((path) => ({ tool: "Edit", path })), "ask", context), []);
  assert.deepEqual(await mismatchesPerAuthority(["printf '[core]\\n hooksPath=/tmp/e\\n' >> ~/.gitconfig-other"], "ask", context), []);
  assert.deepEqual(await mismatches(["cat ~/.gitconfig"], "pass", context), []);
});
