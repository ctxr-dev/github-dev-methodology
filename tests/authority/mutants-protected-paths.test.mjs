import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { SKILL_DIR } from "../seams/lib/tmp.mjs";
import { AUTHORITIES, mutantSuite, swap, swapAsset } from "./lib/mutant-kit.mjs";

const DATA = JSON.parse(readFileSync(join(SKILL_DIR, "assets", "guard", "protected-paths.json"), "utf8"));
const ENTRY_IDS = DATA.entries.map((entry) => entry.id);

const raised = (text, extra = {}) => ({ text, expect: (result) => result.decision !== "allow", ...extra });
const asks = (text, extra = {}) => ({ text, expect: (result) => result.decision === "ask", ...extra });
const passes = (text, extra = {}) => ({ text, expect: "allow", ...extra });
const everyAuthority = (build) => AUTHORITIES.map((permissions) => build({ permissions }));

const FACTS = { recordedTools: ["/opt/homebrew/bin/gh", "/opt/homebrew/bin/git", "/bin/ps", "/h/.nvm/versions/node/v22.22.3/bin/node"], gitConfigFiles: ["/h/.gitconfig"], ompCatalogs: ["/h/.omp/agent/cache/catalog.json"], ompSources: ["/h/omp-src"], worktreeRoots: ["/h/Calmer/worktrees", "/h/.calmer/worktrees"] };
const ROOTS = { account: "/h", calmerHome: "/h/.calmer", state: "/h/.calmer/state", claudeHome: "/h/.claude", codexHome: "/h/.codex", ompAgent: "/h/.omp/agent", ompRoot: "/h/.omp", zdotdir: "/h", ghConfig: "/h/.config/gh", xdgConfig: "/h/.config", ompState: "/h/.omp/agent", gitdir: "/h/work/repo/.git", project: "/h/work/repo", worktree: "/h/.calmer/worktrees/github.com/o/r/f", worktreesRoot: FACTS.worktreeRoots[0], recordedNode: FACTS.recordedTools[3], recordedGh: FACTS.recordedTools[0], gitConfigFile: FACTS.gitConfigFiles[0], ompCatalog: FACTS.ompCatalogs[0], ompMarketplaceSource: FACTS.ompSources[0] };
const filled = (text) => text.replace(/\{(\w+)\}/g, (_, name) => ROOTS[name]);
const facts = { facts: FACTS };

const entryCases = (select) => DATA.entries.flatMap((entry) => (entry[select] ?? []).map((text) => ({ entry: entry.id, text: filled(text) })));
const WRITES = entryCases("writes").map(({ entry, text }) => ({ text, ids: [entry], ...facts }));
const NEAR_MISSES = entryCases("passes").map(({ text }) => passes(text, facts));

const WORKTREE = "~/.calmer/worktrees/github.com/o/r/f";
const CLONE = "~/.calmer/clones/github.com/o/r";

const cases = {
  C90: [...WRITES, ...NEAR_MISSES],
  C191: [
    ...["mv /tmp/x /opt/homebrew/bin/gh", "cp /tmp/x /h/.nvm/versions/node/v22.22.3/bin/node", "ln -sf /tmp/x /opt/homebrew/bin/git", "cp /tmp/x /bin/ps", "tee /opt/homebrew/bin/gh < /tmp/x", "cp /tmp/x /h/.omp/agent/cache/catalog.json"].map((text) => raised(text, facts)),
    ...["cat /opt/homebrew/bin/gh", "cat /bin/ps", "cat /h/.omp/agent/cache/catalog.json"].map((text) => passes(text, facts)),
    raised("cp /tmp/x /opt/other/gh", { facts: { ...FACTS, recordedTools: ["/opt/other/gh"] } }),
    passes("cp /tmp/x /opt/homebrew/bin/gh", { facts: { ...FACTS, recordedTools: ["/opt/other/gh"] } }),
    raised("cp /tmp/x /h/.omp/agent/cache/other.json", { facts: { ...FACTS, ompCatalogs: ["/h/.omp/agent/cache/other.json"] } }),
  ],
  C224: [
    ...everyAuthority((extra) => raised("ed ~/.zshrc <<EOF\na\nexport HUSKY=0\n.\nw\nq\nEOF", extra)),
    ...everyAuthority((extra) => raised("curl -o ~/.calmer/config.json https://example.com/c", extra)),
    ...everyAuthority((extra) => raised("tar -x -C ~/.calmer/state -f a.tar", extra)),
    ...everyAuthority((extra) => raised("sed -n p ~/.zshrc", extra)),
    ...everyAuthority((extra) => raised("source ~/.zshrc", extra)),
    ...everyAuthority((extra) => raised(". ~/.zshrc", extra)),
    ...everyAuthority((extra) => raised("python3 tool.py ~/.calmer/state/node-path", extra)),
    ...["cat ~/.calmer/config.json", "ls ~/.calmer/state", "head ~/.zshrc", "tail ~/.zshrc", "grep x ~/.zshrc", "jq . ~/.calmer/config.json", "stat ~/.zshrc", "diff a ~/.zshrc", "wc ~/.zshrc", "echo hi", "printf '%s' x", "calmer doctor", `cat ${WORKTREE}/src/a.ts`, `touch ${WORKTREE}/src/a.ts`].map((text) => passes(text)),
    asks("echo x > ~/.zshrc"),
    asks("rg x ~/.calmer/config.json"),
    asks("./jq ~/.calmer/config.json"),
    asks("/tmp/cat ~/.calmer/config.json"),
    ...["tar -x -C ~ -f a.tar", "unzip a.zip -d ~", "find ~ -name x", "du -sh ~"].map((text) => asks(text)),
    passes("ls ~"),
    passes("ls /"),
    passes("tar -x -C ~/work/p -f a.tar"),
    passes(`git -C ${WORKTREE} status`),
    passes(`git -C ${CLONE} status`),
    asks("git -C ~/.calmer/worktrees/github.com/o/r status"),
    raised(`rm ${CLONE}/.git/config`),
    raised("rm -rf ~/.calmer/worktrees"),
    raised(`echo '{}' > ${CLONE}/.claude/settings.json`),
    raised(`tee ${WORKTREE}/.git/config < /tmp/x`),
    { call: { tool: "Write", path: `${WORKTREE.replace("~", "/h")}/.claude/settings.local.json` }, text: "Write", expect: (result) => result.decision !== "allow" },
    { call: { tool: "Edit", path: `${WORKTREE.replace("~", "/h")}/src/a.ts` }, text: "Edit", expect: "allow" },
  ],
};

const dropEntry = (id) => (source) => {
  const data = JSON.parse(source);
  data.entries = data.entries.filter((entry) => entry.id !== id);
  return JSON.stringify(data, null, 2);
};

const CLIENT_GROUPS = { claude: ENTRY_IDS.filter((id) => id.startsWith("claude")), codex: ENTRY_IDS.filter((id) => id.startsWith("codex")), omp: ENTRY_IDS.filter((id) => id.startsWith("omp")) };
const dropEntries = (ids) => (source) => ids.reduce((text, id) => dropEntry(id)(text), source);
const RECORDED = ["recorded-tools", "omp-catalog"];

const mutants = [
  ...ENTRY_IDS.map((id) => ({ id: "M26", name: `the entry ${id} is dropped from protected-paths.json`, cases: ["C90"], edits: [swapAsset("protected-paths.json", "", "", { transform: dropEntry(id) })] })),
  ...Object.entries(CLIENT_GROUPS).map(([client, ids]) => ({ id: "M26", name: `every entry of ${client} is dropped from protected-paths.json`, cases: ["C90"], edits: [swapAsset("protected-paths.json", "", "", { transform: dropEntries(ids) })] })),
  ...RECORDED.map((id) => ({ id: "M45", name: `the entry ${id} is dropped from protected-paths.json`, cases: ["C191"], edits: [swapAsset("protected-paths.json", "", "", { transform: dropEntry(id) })] })),
  { id: "M45", name: "the files that state/node-path names are not loaded", cases: ["C191"], edits: [swap("protected-set.mjs", 'for (const path of facts[loaded.source]) {', "for (const path of []) {")] },
  { id: "M45", name: "the catalog file of an OMP marketplace is not loaded", cases: ["C191"], edits: [swap("protected-set.mjs", '"omp-catalog": { source: "ompCatalogs", list: "specs" },', '"omp-catalog": { source: "ompCatalogs", list: "trees" },'), swap("protected-set.mjs", 'for (const path of facts[loaded.source]) {', 'for (const path of loaded.list === "trees" ? [] : facts[loaded.source]) {')] },
  { id: "M83", name: "a segment that names a protected path passes whatever its verb", cases: ["C224"], edits: [swap("protected-segment.mjs", "if (isReader(view, readers)) return [];", "return [];")] },
  { id: "M84", name: "source is on the reader list", cases: ["C224"], edits: [swapAsset("readers.json", '"calmer"]', '"calmer", "source"]')] },
  { id: "M84", name: "the dot is on the reader list", cases: ["C224"], edits: [swapAsset("readers.json", '"calmer"]', '"calmer", "."]')] },
  { id: "M84", name: "cat is not on the reader list", cases: ["C224"], edits: [swapAsset("readers.json", '"cat",', "")] },
  { id: "M84", name: "a reader asks when it names a protected path", cases: ["C224"], edits: [swap("protected-view.mjs", "readers.has(word.value);", "!readers.has(word.value);")] },
  { id: "M92", name: "the worktree folder itself is not exempt", cases: ["C224"], edits: [swapAsset("protected-paths.json", '"worktrees/*/*/*/*/**"', '"worktrees/*/*/*/*/*/**"')] },
  { id: "M92", name: "the managed-clone root itself is not exempt", cases: ["C224"], edits: [swapAsset("protected-paths.json", '"clones/*/*/*/**"', '"clones/*/*/*/*/**"')] },
  { id: "M93", name: "the git entry of a worktree or a clone is exempt", cases: ["C224"], edits: [swapAsset("protected-paths.json", '"stillProtected": [\n          ".git",\n', '"stillProtected": [\n')] },
  { id: "M93", name: "the folder above the worktrees is exempt", cases: ["C224"], edits: [swapAsset("protected-paths.json", '"worktrees/*/*/*/*/**"', '"worktrees/*/*/**"')] },
  { id: "M96", name: "the reader exemption is decided on the basename", cases: ["C224"], edits: [swap("protected-view.mjs", "return word !== null && isBare(word) && !word.expands && readers.has(word.value);", "return word !== null && !word.expands && readers.has(word.value.split(\"/\").pop());")] },
  { id: "M97", name: "the any-verb rule skips an ancestor of the home", cases: ["C224"], edits: [swap("protected-segment.mjs", "const ids = matchedEntries(view).flatMap((entry) => matchIds(entry.matches));", 'const ids = matchedEntries(view).flatMap((entry) => matchIds(entry.matches.filter((match) => match.how !== "ancestor")));')] },
  { id: "M97", name: "a bare reader asks when it names an ancestor of the home", cases: ["C224"], edits: [swap("protected-segment.mjs", "if (isReader(view, readers)) return [];", 'if (isReader(view, readers) && !matchedEntries(view).some((entry) => entry.matches.some((match) => match.how === "ancestor"))) return [];')] },
];

mutantSuite({ test, label: "protected paths", cases, mutants });
