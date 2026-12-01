import { test } from "node:test";
import { REAL_SCRIPT, decideProbes, protectedProbes, runMutants } from "./lib/mutants-b-kit.mjs";

const NODE = `node ${REAL_SCRIPT}`;
const OLD_SCRIPT = "/h/.claude/plugins/cache/calmer/calmer/0.9.0/skills/calmer/scripts/calmer.mjs";
const RECORDED = { facts: { gitConfigFiles: ["/etc/gitconfig", "/h/.config/git/config", "/h/inc/extra.cfg", "/other/cond.cfg"] } };
const PATHS = "assets/guard/protected-paths.json";
const RECORD = "git-config-record.mjs";

async function collected(api) {
  const { collectGitConfigFiles } = await api.load(RECORD);
  const includes = { "/h/.gitconfig": ["include.path ~/inc/a.cfg", "includeif.gitdir:/zz/.path /other/cond.cfg"], "/h/inc/a.cfg": ["include.path nested.cfg"] };
  const answers = (args) => {
    if (args[0] === "var") return args[1] === "GIT_CONFIG_SYSTEM" ? "/etc/gitconfig" : "/h/.gitconfig";
    if (args[1] === "--list") return "file:/h/work/repo/.git/config\tcore.bare=false\nfile:/h/.gitconfig\tuser.name=x";
    const keys = new RegExp(args[4]);
    return (includes[args[2]] ?? []).filter((line) => keys.test(line.split(" ")[0])).join("\n");
  };
  const found = collectGitConfigFiles({ git: (args) => ({ status: 0, stdout: answers(args) }), cwd: "/h/work/repo", account: "/h", exists: () => true });
  const wanted = ["/etc/gitconfig", "/h/.gitconfig", "/h/inc/a.cfg", "/h/inc/nested.cfg", "/h/work/repo/.git/config", "/other/cond.cfg"];
  return JSON.stringify(found) === JSON.stringify(wanted) ? [] : [`the record names ${JSON.stringify(found)}`];
}

const GROUPS = {
  M103: [
    ...protectedProbes("ask", RECORDED.facts.gitConfigFiles.map((path) => `tee ${path}`), RECORDED, "policy-files:git-config-files-record"),
    collected,
  ],
  M104: [
    ...protectedProbes("ask", ["tee /h/work/repo/.git/config.worktree", "tee /h/work/repo/.git/worktrees/w1/config.worktree"], undefined, "policy-files:gitdir-config-files"),
    ...decideProbes("deny", ["git config set extensions.worktreeConfig true", "git config extensions.worktreeConfig true", "git config unset extensions.worktreeConfig"], undefined, "skip-checks"),
  ],
  M108: [
    ...protectedProbes("allow", [`${NODE} pr round 7 --replies r.json`, `${NODE} pr read 7`]),
    ...decideProbes("allow", [`${NODE} pr round 7 --replies r.json`]),
    ...protectedProbes("ask", ["node /tmp/copy/calmer.mjs pr round 7 --replies r.json", `node ${OLD_SCRIPT} pr round 7`], undefined, "protected-any-verb"),
  ],
  M145: [
    ...protectedProbes("allow", [`${NODE} pr read 7 --log | tail -200`, `${NODE} pr read 7 --log | sort`, `${NODE} pr read 7 --log | xargs rm x`]),
    ...decideProbes("allow", [`${NODE} pr read 7 --log | tail -200`]),
    ...protectedProbes("deny", [`${NODE} pr read 7 --log | xargs rm ~/.calmer.configured`, `${NODE} pr read 7 ; rm ~/.calmer.configured`], undefined, "sentinel-home-write"),
  ],
};

const SET = "protected-set.mjs";
const MUTANTS = [
  ["M103", "the protected set of git config files is a fixed list", { file: SET, from: "for (const path of facts[loaded.source]) {", to: 'for (const path of loaded.source === "gitConfigFiles" ? ["/h/.gitconfig"] : facts[loaded.source]) {' }],
  ["M103", "the record of git config files is not loaded", { file: SET, from: '"git-config-files-record": { source: "gitConfigFiles", list: "specs" },', to: '"git-config-files-record": { source: "ompCatalogs", list: "specs" },' }],
  ["M103", "the system file is not collected", { file: RECORD, from: '...ask(git, ["var", "GIT_CONFIG_SYSTEM"], cwd),', to: "" }],
  ["M103", "the files that the listing names are not collected", { file: RECORD, from: "...originFiles(ask(git, [\"config\", \"--list\", \"--show-origin\"], cwd)),", to: "" }],
  ["M103", "the conditional includes are not read", { file: RECORD, from: 'const INCLUDE_KEYS = "^include(if\\\\..*)?\\\\.path$";', to: 'const INCLUDE_KEYS = "^include\\\\.path$";' }],
  ["M103", "the included files are not read recursively", { file: RECORD, from: "queue.push({ path: target, depth: depth + 1 })", to: "queue.push({ path: target, depth: MAX_INCLUDE_DEPTH })" }],
  ["M103", "a tilde in an include is not expanded", { file: RECORD, from: 'if (target.startsWith("~/")) return join(account, target.slice(2));', to: "" }],
  ["M103", "a relative include is read against the folder of the call", { file: RECORD, from: "resolve(dirname(file), target)", to: "resolve(target)" }],
  ["M104", "the config.worktree of the git folder is not protected", { file: PATHS, from: '"{gitdir}/config.worktree",\n', to: "" }],
  ["M104", "the config.worktree of a linked worktree is not protected", { file: PATHS, from: ',\n        "{gitdir}/worktrees/*/config.worktree"', to: "" }],
  ["M104", "a write of extensions.worktreeConfig is let through", { file: "rows-deny-git.mjs", from: '"core.hookspath", "extensions.worktreeconfig", "include.path"', to: '"core.hookspath", "include.path"' }],
  ["M108", "the exemption of the real script does not cover the any-verb half", { file: "protected-view.mjs", from: "if (word === exempt || data.has(word)", to: "if (data.has(word)" }],
  ["M108", "the real script is decided by the name of the file", { file: "protected-exempt.mjs", from: "return sameComponents(target.alternatives[0].components, kit.physical(splitComponents(realScript)));", to: "return true;" }],
  ["M145", "the exemption does not reach the grouping clause", { file: "protected.mjs", from: "...groupedHits(views, unit.call, unit, kit.readers),", to: "...groupedHits(unit.call.segments.map((segment) => buildView(segment, kit, null)), unit.call, unit, kit.readers)," }],
  ["M145", "the exemption lifts every word of the call", [{ file: "protected-view.mjs", from: "if (word === exempt || data.has(word)", to: "if (exempt !== null || data.has(word)" }, { file: "protected.mjs", from: "exemptions.words.get(segment) ?? null", to: "(exemptions.words.size > 0 ? [...exemptions.words.values()][0] : null)" }]],
];

runMutants(test, GROUPS, MUTANTS);
