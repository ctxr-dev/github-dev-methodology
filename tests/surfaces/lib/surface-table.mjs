export const CLIENTS = Object.freeze(["claude", "omp", "codex"]);

export const NO_SURFACE = Object.freeze(["drift", "secrets", "config guard"]);

export const CLI_ONLY_FILES = Object.freeze(["adopt", "help", "iterations", "naming", "probe", "secrets", "stack-status", "validate", "validate-release", "worktrees"]);

export const ARGS_TOKEN = "{args}";

const ARGS = ARGS_TOKEN;

export const SURFACES = Object.freeze([
  {
    name: "init",
    description: "choose Calmer's settings for your defaults, an organization or one repository",
    hint: "[--layer global|org|repo]",
    github: false,
    explicit: false,
    steps: ["Follow the question rules of the calmer skill: ask with the client's own question tool, then run `calmer init` with the answers as flags."],
  },
  {
    name: "status",
    description: "show which work needs you, which waits and which an agent holds",
    hint: "[--json]",
    github: false,
    explicit: false,
    steps: [`Run \`calmer status ${ARGS}\`.`],
  },
  {
    name: "work",
    description: "claim a work key and open its locked worktree",
    hint: "[<key>] [--branch <name>] [--base <ref>] [--brief-file <file>]",
    github: false,
    explicit: false,
    steps: [`Run \`calmer work ${ARGS}\`: it claims the work key and opens its worktree.`, "Do the work inside that worktree and never in the main checkout."],
  },
  {
    name: "plan",
    description: "turn an approved plan into GitHub issues",
    hint: "<plan file or text>",
    github: true,
    explicit: false,
    steps: [
      "Hold the short grill of the calmer skill first: at most 5 questions, one at a time; the answers become decision lines under the epic's Decision log.",
      "Write the manifest from the plan and the answers, run `calmer plan sync <manifest> --dry-run` and show what it printed.",
      "Run `calmer plan sync <manifest>` only after the user agrees.",
    ],
  },
  {
    name: "pr",
    description: "check a pull request, ask its reviewers, wait for the review and answer it",
    hint: "<pull request number>",
    github: true,
    explicit: false,
    steps: [
      `Run \`calmer pr check ${ARGS}\` for the size, the title and the disclosure.`,
      "Run `calmer pr request-reviews <pr>` and then `calmer pr watch <pr> --bounded 540`.",
      "When the watch says that a round is due, follow the review round loop of the calmer skill with `calmer pr read <pr>` and `calmer pr round <pr>`.",
    ],
  },
  {
    name: "merge",
    description: "merge one pull request that is ready, and print what the merge was based on",
    hint: "<pull request number>",
    github: true,
    explicit: false,
    steps: [`Run \`calmer merge ${ARGS}\` and show what it printed.`, "When a hook denies it, follow the denial rule of the calmer skill: say so, give the user the command for a terminal and stop."],
  },
  {
    name: "release",
    description: "hand a work key back and unlock its worktree",
    hint: "[<key>]",
    github: false,
    explicit: false,
    steps: [`Run \`calmer release ${ARGS}\`: it hands the work key back and unlocks its worktree.`],
  },
  {
    name: "config",
    description: "read and change Calmer settings",
    hint: "explain <key> | set --scope global|org|repo <key> <value> | unset --scope <layer> <key> | move <old> <new>",
    github: false,
    explicit: false,
    steps: [
      `Run \`calmer config ${ARGS}\`: \`explain\` shows the value that applies and where it comes from, \`set\` and \`unset\` change one setting after a preview, and \`move\` renames the settings of a repository.`,
      "Run `calmer config --help` for the exact form.",
    ],
  },
  {
    name: "cleanup",
    description: "preview and remove merged worktrees and old lease state",
    hint: "[--only worktrees|state] [--apply <preview-id>]",
    github: false,
    explicit: false,
    steps: [
      "Run `calmer cleanup` first: it only prints a preview.",
      "Show the preview exactly as printed, and run `calmer cleanup --apply <preview-id>` only after the user agrees.",
    ],
  },
  {
    name: "doctor",
    description: "check that Calmer works on this machine and say what to fix",
    hint: "[--json]",
    github: false,
    explicit: false,
    steps: [`Run \`calmer doctor ${ARGS}\`.`, "Print every table exactly as Calmer printed it, and never sum up a failing row."],
  },
  {
    name: "split",
    description: "print a plan that splits a big change into pull requests that fit the size limit",
    hint: "",
    github: false,
    explicit: true,
    steps: [`Run \`calmer split ${ARGS}\` and show the plan it prints.`],
  },
  {
    name: "contribute",
    description: "guide a fix or an issue for Calmer itself back to its project, with a preview at every public step",
    hint: "[--from-drift <id>] [--distinct <n>] | start | send [--issue-only] [--apply <id>]",
    github: false,
    explicit: true,
    steps: [`Run \`calmer contribute ${ARGS}\`.`, "Never start it unasked and never offer it twice in one session."],
  },
]);

export const USER_COMMANDS = Object.freeze(SURFACES.map((surface) => surface.name));

export function genericEntry(name, meta) {
  const form = name.replaceAll("-", " ");
  const hint = typeof meta.usage === "string" ? meta.usage.replace(/^calmer\s+/, "").replace(new RegExp(`^${form}\\s*`), "") : "";
  return { name, description: undefined, hint, github: false, explicit: false, steps: [`Run \`calmer ${form} ${ARGS}\`.`] };
}
