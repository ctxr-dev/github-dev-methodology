const STEPS = "tests/tools/gate/steps.mjs";
const RECORD = "tests/tools/gate/record.mjs";
const OUTSIDE = "docs/dev/outside-pull-requests.md";

const swap = (file, find, replace) => ({ file, find, replace });
const killer = (file, test) => ({ file, test });

const OFFLINE_GIT_CONFIG = killer("tests/gate/steps-home.test.mjs", "an offline step never sees the git config or the config folder of the caller, so a config that signs tags cannot reach its tests");
const STALE_TEMPORARY = killer("tests/gate/record.test.mjs", "a write removes the temporary file of a writer that is gone and keeps the one of a writer that still runs");
const OUTSIDE_PAGE = killer("tests/gate/gate-hygiene.test.mjs", "the page for outside pull requests says that the record does not stop a person and where the records are read");

export const rows = [
  {
    id: "m2950-an-offline-step-reads-the-git-config-of-the-caller",
    mutant: "M2950",
    defect: "an offline step gets a fresh HOME but keeps the GIT_CONFIG_GLOBAL of the caller, so a config that signs tags reaches the tests of the unit step and turns the gate red",
    killedBy: [OFFLINE_GIT_CONFIG],
    edits: [swap(STEPS, "GIT_CONFIG_GLOBAL: join(home, \".gitconfig\"), ", "")],
  },
  {
    id: "m2951-an-offline-step-reads-the-config-folder-of-the-caller",
    mutant: "M2951",
    defect: "an offline step gets a fresh HOME but keeps the XDG_CONFIG_HOME of the caller, so the config of another tool, the gh token among it, reaches the offline tests",
    killedBy: [OFFLINE_GIT_CONFIG],
    edits: [swap(STEPS, "XDG_CONFIG_HOME: join(home, \".config\"), ", "")],
  },
  {
    id: "m2952-a-write-keeps-the-temporary-file-of-a-killed-writer",
    mutant: "M2952",
    defect: "a write keeps the temporary file that a killed writer left, so the evidence folder fills with files that nothing reads and the refusal never mentions",
    killedBy: [STALE_TEMPORARY],
    edits: [swap(RECORD, "if (pid !== undefined && !isRunning(Number(pid)))", "if (pid !== undefined && isRunning(Number(pid)))")],
  },
  {
    id: "m2953-the-page-for-outside-pull-requests-drops-the-forging-limit",
    mutant: "M2953",
    defect: "the page for the maintainer who merges an outside pull request no longer says that the record guards against mistakes and not deliberate forging, so the maintainer takes the record for proof",
    killedBy: [OUTSIDE_PAGE],
    edits: [swap(OUTSIDE, "The record guards against mistakes, not deliberate forging", "The record is the proof of the gate")],
  },
];
