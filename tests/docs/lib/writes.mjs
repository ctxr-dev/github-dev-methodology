import { homeTree } from "../../../plugins/calmer/skills/calmer/scripts/core/paths.mjs";
import { homeAllowlist, homeStateFiles, repoProblems } from "../../helpers/footprint.mjs";

export const WRITES_HEADING = "What Calmer writes";
export const HOME_HEADING = "The Calmer home";

const SAMPLE_HOME = "/home-sample";
const NO_CONFIG = "";
const FILE = "f:420:sample";
const TEMPLATE = ".github/ISSUE_TEMPLATE/bug.yml";

const HOME_NOTES = Object.freeze({
  config: "your own defaults, the first place",
  profiles: "profiles that you named yourself",
  orgs: "the settings of an organization, the second place",
  repos: "the settings of a project, the third place",
  clones: "the managed clone of the Calmer project, only after your yes to contribute start",
  contrib: "the bundle, record and proof of each contribution, only after your yes to contribute start",
  leases: "which agent holds which task",
  worktrees: "the separate working copy of each task, only while no other folder is recorded",
  drift: "reports about tools that Calmer relies on",
  previews: "saved previews that wait for your yes",
  secretsKey: "the key behind Calmer's secret records",
  secretsAllow: "the secrets that you chose to allow",
});

const REPO_ALLOWED = Object.freeze([".git/worktrees/wt/HEAD", ".git/refs/calmer/pruned/sample", ".git/objects/aa/sample"]);
const REPO_REFUSED = Object.freeze([".git/hooks/pre-commit", "notes.txt", ".github/workflows/ci.yml"]);
const WORKTREE_CONFIG = '[worktree "wt"]\npath = /wt\n[extensions]\nworktreeConfig = true\n';
const REMOTE_CONFIG = '[remote "origin"]\nurl = https://example.invalid/x.git\n';

const probe = (path, options) => repoProblems({ files: new Map(), config: NO_CONFIG }, { files: new Map([[path, FILE]]), config: NO_CONFIG }, options);

const configProbe = (config) => repoProblems({ files: new Map([[".git/config", FILE]]), config: NO_CONFIG }, { files: new Map([[".git/config", "f:420:changed"]]), config });

export function footprintProblems() {
  const problems = [];
  for (const path of REPO_ALLOWED) if (probe(path).length > 0) problems.push(`the footprint refuses ${path}, which the table says Calmer writes`);
  for (const path of REPO_REFUSED) if (probe(path).length === 0) problems.push(`the footprint allows ${path}, which the table says Calmer never writes`);
  if (probe(TEMPLATE).length === 0) problems.push(`the footprint allows ${TEMPLATE} with no yes`);
  if (probe(TEMPLATE, { templateConsent: true }).length > 0) problems.push(`the footprint refuses ${TEMPLATE} after a yes`);
  if (configProbe(WORKTREE_CONFIG).length > 0) problems.push("the footprint refuses a worktree entry in .git/config");
  if (configProbe(REMOTE_CONFIG).length === 0) problems.push("the footprint allows a remote entry in .git/config");
  return problems;
}

function noteOf(entry) {
  if (entry.key === "state") return homeStateFiles(SAMPLE_HOME).map((path) => path.split("/").pop()).join(", ");
  const note = HOME_NOTES[entry.key];
  if (note === undefined) throw new Error(`the home tree entry "${entry.key}" has no note for the docs: add it to HOME_NOTES in tests/docs/lib/writes.mjs`);
  return note;
}

export function homeEntries(tree = homeTree(SAMPLE_HOME)) {
  return homeAllowlist(SAMPLE_HOME, tree).map((entry) => ({ ...entry, name: entry.exact ? entry.path : `${entry.path}/`, note: noteOf(entry) }));
}

export function homeTreeBlock(tree) {
  const entries = homeEntries(tree);
  const width = Math.max(...entries.map((entry) => entry.name.length));
  const rows = entries.map((entry, index) => `${index === entries.length - 1 ? "└──" : "├──"} ${entry.name.padEnd(width)}  ${entry.note}`);
  return ["~/.calmer/", ...rows].join("\n");
}

const code = (name) => `\`${name}\``;

export function writesTable(tree) {
  const problems = footprintProblems();
  if (problems.length > 0) throw new Error(problems.join("; "));
  const entries = homeEntries(tree);
  const listed = (items) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);
  const folders = listed(entries.filter((entry) => !entry.exact && entry.key !== "worktrees").map((entry) => code(entry.name)));
  const files = listed(entries.filter((entry) => entry.exact).map((entry) => code(entry.name)));
  const state = listed(homeStateFiles(SAMPLE_HOME).map((path) => code(path.split("/").pop())));
  const rows = [
    ["Your Calmer home, `~/.calmer` unless you chose another folder", `The folders ${folders}, and the files ${files}. The folder \`state/\` holds ${state}. The managed clone and the bundles of a contribution appear only after an explicit yes at \`contribute start\`. A home whose \`config.json\` records no folder for working copies also holds a \`worktrees/\` folder.`, "From the first `calmer init` or `calmer config set`."],
    ["Your folder for working copies, `~/Calmer/worktrees` unless you chose another folder", "One folder per working copy that Calmer makes, under `<host>/<owner>/<repo>/`. It is outside the hidden Calmer home, so a file manager shows it. Its path is the value `worktrees.root` in the `config.json` of your Calmer home. No agent can change that value.", "`calmer init` asks for the folder and records it, in a terminal, once. `calmer work` makes the working copies."],
    ["The sentinel, `~/.calmer.configured`", "One line with the path of your Calmer home. It holds no secret.", "`calmer init` writes it, in a terminal, once."],
    ["The `.git` folder of your repository", "Worktree metadata, the lock reason of a worktree and local-only refs under `refs/calmer/pruned/*`. Calmer never pushes these refs.", "`calmer work` and `calmer cleanup`."],
    ["The files of your repository", "Nothing, except the issue templates in `.github/ISSUE_TEMPLATE/*` after an explicit yes at question Q2.3. If you answered no, no file is written in your repositories.", "`calmer init`, after your yes."],
    ["Client settings", "On Codex only: `~/.codex/rules/calmer.rules`, after a preview and your yes.", "`calmer init`."],
    ["GitHub", "Only what a command of the active profile does, through Calmer's one request layer (the part that sends every call to GitHub), on explicit commands.", "The command that you or your agent runs, for example `calmer pr round`."],
    ["The Calmer project on GitHub, `ctxr-dev/calmer`", "A fork under your login, one push to it and one pull request or one issue in `ctxr-dev/calmer`. Nothing in your own repositories.", "Only `calmer contribute send --apply`, after the preview and your yes."],
  ];
  return ["| Where | What Calmer writes | Which command, and when |", "|---|---|---|", ...rows.map((row) => `| ${row.join(" | ")} |`)];
}
