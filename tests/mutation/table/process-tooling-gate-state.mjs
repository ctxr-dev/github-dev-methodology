const STEPS = "tests/tools/gate/steps.mjs";
const RECORD = "tests/tools/gate/record.mjs";
const OUTSIDE = "docs/dev/outside-pull-requests.md";

const swap = (file, find, replace) => ({ file, find, replace });
const killer = (file, test) => ({ file, test });

const OFFLINE_GIT_CONFIG = killer("tests/gate/steps-home.test.mjs", "an offline step never sees the git config or the config folder of the caller, so a config that signs tags cannot reach its tests");
const STALE_TEMPORARY = killer("tests/gate/record.test.mjs", "a write removes the temporary file of a writer that is gone and keeps the one of a writer that still runs");
const OUTSIDE_PAGE = killer("tests/gate/gate-hygiene.test.mjs", "the page for outside pull requests says that the record does not stop a person and where the records are read");

const DATA_TEST = "tests/gate/owner-merge-data.test.mjs";
const LISTS = "openspec/ownership/_lists.json";
const CLOSURE = "tests/gate/judge-closure.mjs";
const merges = (path) => killer(DATA_TEST, `npm run merge refuses a pull request that changes only ${path}, which a judge loads`);
const NAMED_BY_A_LITERAL = killer(DATA_TEST, "every data file that a judge names by a literal path is on the owner-merge list or is a document that the judges judge");
const FOLDER_ON_THE_LIST = killer(DATA_TEST, "every file of a data folder that a judge reads is on the owner-merge list, and each folder is read by a judge");
const LITERAL_READER = killer(DATA_TEST, "the literal reader follows a path in a literal, a path next to the judge, a folder joined to a name and an interpolated name, and skips code and product files");
const EXEMPTION_NOT_DEAD = killer(DATA_TEST, "every document that the judges judge is still read by a judge and is not on the owner-merge list, so the exemption is not dead");

const listRow = (id, mutant, defect, killedBy, find, replace) => ({ id, mutant, defect, killedBy, edits: [swap(LISTS, find, replace)] });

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
  listRow("m3231-the-changelog-is-not-on-the-owner-merge-list", "M3231",
    "`CHANGELOG.md`, which the release judge loads, is on no pattern of the owner-merge list, so a pull request that deletes the release notes is merged by `npm run merge` without the owner",
    [merges("CHANGELOG.md"), NAMED_BY_A_LITERAL], "\"CHANGELOG.md\",", "\"CHANGELOG.mdx\","),
  listRow("m3232-the-docs-oracles-are-not-on-the-owner-merge-list", "M3232",
    "the limit list and the other oracles of the docs judge in `tests/fixtures/docs` are on no pattern of the owner-merge list, so a pull request that empties `limits.json` is merged without the owner",
    [merges("tests/fixtures/docs/limits.json"), merges("tests/fixtures/docs/added-later.json"), FOLDER_ON_THE_LIST], "\"tests/fixtures/docs/**\",", "\"tests/fixtures/docs/limits.json\","),
  listRow("m3233-the-approved-copy-is-not-on-the-owner-merge-list", "M3233",
    "`tests/fixtures/copy/approved.md`, the list of approved copy that the docs judge compares the README with, is on no pattern of the owner-merge list, so a pull request that empties it is merged without the owner",
    [merges("tests/fixtures/copy/approved.md"), NAMED_BY_A_LITERAL], "\"tests/fixtures/copy/approved.md\",\n    \"evals/BARS.md\",", "\"tests/fixtures/copy/approved.mdx\",\n    \"evals/BARS.md\","),
  listRow("m3234-the-mutation-table-is-not-on-the-owner-merge-list", "M3234",
    "the table files of the mutation runner are on no pattern of the owner-merge list, so a pull request that empties a table file removes its mutants and is merged without the owner",
    [merges("tests/mutation/table/doctor.mjs"), merges("tests/mutation/table/added-later.mjs"), FOLDER_ON_THE_LIST], "\"tests/mutation/table/**\",", "\"tests/mutation/table/process-tooling.mjs\","),
  listRow("m3235-the-eval-bars-are-not-on-the-owner-merge-list", "M3235",
    "`evals/BARS.md`, the bars that the evals are graded against and that the record digests, is on no pattern of the owner-merge list, so a pull request that lowers a bar is merged without the owner",
    [merges("evals/BARS.md"), NAMED_BY_A_LITERAL], "\"evals/BARS.md\",", "\"evals/BARS.mdx\","),
  {
    id: "m3236-the-reader-of-literal-paths-drops-a-path-next-to-the-judge",
    mutant: "M3236",
    defect: "the reader of the literal paths of the judges does not join a literal to the folder of the judge, so the mutation table that `tests/mutation/run.mjs` names as `table` is not a read and a data folder can leave the list unseen",
    killedBy: [LITERAL_READER, FOLDER_ON_THE_LIST],
    edits: [swap(CLOSURE, ", ...literals.map((literal) => join(dirname(file), literal))", "")],
  },
  {
    id: "m3237-the-reader-of-literal-paths-keeps-the-interpolation",
    mutant: "M3237",
    defect: "the reader of the literal paths of the judges keeps the text of an interpolation, so a name that a judge builds as a constant folder and a file name is no read and the file leaves the list unseen",
    killedBy: [LITERAL_READER],
    edits: [swap(CLOSURE, ".replace(INTERPOLATION, \"\")", "")],
  },
  {
    id: "m3238-a-document-that-the-judges-judge-is-missing-from-the-exemption",
    mutant: "M3238",
    defect: "the README is read by a judge and is neither on the owner-merge list nor among the documents that the judges judge, and the completeness test does not name it",
    killedBy: [NAMED_BY_A_LITERAL],
    edits: [swap(DATA_TEST, "\"README.md\",\n  \"AGENTS.md\",", "\"AGENTS.md\",")],
  },
  {
    id: "m3239-an-exemption-for-a-file-on-the-owner-merge-list-is-kept",
    mutant: "M3239",
    defect: "the changelog is both on the owner-merge list and among the documents that the judges judge, so the exemption is dead and the next removal of the pattern passes unseen",
    killedBy: [EXEMPTION_NOT_DEAD],
    edits: [swap(DATA_TEST, "\"docs/install/omp.md\",", "\"docs/install/omp.md\",\n  \"CHANGELOG.md\",")],
  },
];
