const VERIFY = "tests/tools/gate/verify.mjs";
const RELEASE_TESTS = "tests/gate/verify-release.test.mjs";

const swap = (find, replace) => ({ file: VERIFY, find, replace });
const killer = (test) => ({ file: RELEASE_TESTS, test });

const THREE_CLIENTS = killer("the three clients a release names are claude, codex and omp");
const COVERED = killer("a release passes when the export left e2e:live and e2e:clients unavailable and the owner-run sections cover them");
const LIVE_ONLY_WHEN_PASSING = killer("an unavailable e2e:live in check is covered only by a passing e2e-live section");
const CLIENTS_ONLY_WHEN_PASSING = killer("an unavailable e2e:clients in check is covered only by a passing e2e-clients section");
const OTHER_STEP = killer("an unavailable step other than the two owner-run steps still fails a release");
const CLIENTS_ONE = killer("an e2e-clients section that names one client fails a release and names the missing clients");
const EVALS_ONE = killer("an evals section that names one client fails a release and names the missing clients");
const EXEMPT_EMPTY = killer("the list of clients a release lets be left out is empty");
const EXEMPT_ONLY_THAT = killer("a client on the exempt list may be left out of a section, and only that client");
const MATRIX_TESTS = "tests/gate/verify.test.mjs";
const matrixKiller = (test) => ({ file: MATRIX_TESTS, test });
const TARBALL_REQUIRED = matrixKiller("a release record whose matrix lacks the tarball entry fails");
const GUARD_REQUIRED = matrixKiller("a release record whose matrix lacks the skills-exclusion guard fails");
const BOTH_REQUIRED = matrixKiller("a release record whose matrix names only the legs fails and names both missing entries");
const EVIDENCE_TESTS = "tests/gate/owner-merge-evidence.test.mjs";
const evidenceKiller = (test) => ({ file: EVIDENCE_TESTS, test });
const ON_OWNER_MERGE = evidenceKiller("every file that writes a section of the release record or judges it is on the owner-merge list");
const IN_GATE_DIGEST = evidenceKiller("every file that writes a section of the release record or judges it, except the validate-release code, is under a gate prefix of process-tooling");
const NO_DEAD_PREFIX = evidenceKiller("no gate prefix of process-tooling matches zero tracked files");
const OWNER_LISTS = "openspec/ownership/_lists.json";
const GATE_PREFIXES = "openspec/ownership/process-tooling.json";

export const rows = [
  {
    id: "m1750-an-owner-run-step-is-covered-whatever-its-section-says",
    mutant: "M1750",
    defect: "a release accepts e2e:live or e2e:clients as unavailable in check even when the section of that runner is failing or unavailable",
    killedBy: [LIVE_ONLY_WHEN_PASSING, CLIENTS_ONLY_WHEN_PASSING],
    edits: [swap(".filter(([, owner]) => sectionProblems(record, owner, true).length === 0)", ".filter(() => true)")],
  },
  {
    id: "m1751-no-owner-run-step-is-ever-covered",
    mutant: "M1751",
    defect: "a release never accepts e2e:live or e2e:clients as unavailable in check, so the record of the export can never pass",
    killedBy: [COVERED],
    edits: [swap('if (section !== "check") return UNAVAILABLE_ALLOWED;', "return UNAVAILABLE_ALLOWED;")],
  },
  {
    id: "m1752-the-owner-section-is-read-as-a-push-section",
    mutant: "M1752",
    defect: "the section of an owner-run step is judged as a push section, so an unavailable e2e-live or e2e-clients section covers its own step",
    killedBy: [LIVE_ONLY_WHEN_PASSING, CLIENTS_ONLY_WHEN_PASSING],
    edits: [swap("sectionProblems(record, owner, true).length === 0", "sectionProblems(record, owner, false).length === 0")],
  },
  {
    id: "m1753-every-unavailable-step-is-covered",
    mutant: "M1753",
    defect: "a release accepts any unavailable step of check, not only the two owner-run steps",
    killedBy: [OTHER_STEP],
    edits: [swap(".map(([step]) => step);", ".map(([step]) => step).concat(CHECK_STEPS);")],
  },
  {
    id: "m1754-a-release-needs-no-client-section-to-name-every-client",
    mutant: "M1754",
    defect: "a release accepts an e2e-clients or evals section that names fewer than claude, codex and omp",
    killedBy: [CLIENTS_ONE, EVALS_ONE],
    edits: [swap("release && CLIENT_SECTIONS.includes(section) ? clientProblems(entries, section) : []", "false ? clientProblems(entries, section) : []")],
  },
  {
    id: "m1755-omp-is-not-a-release-client",
    mutant: "M1755",
    defect: "the list of clients a release names holds claude and codex only",
    killedBy: [THREE_CLIENTS, CLIENTS_ONE, EVALS_ONE],
    edits: [swap('export const CLIENTS = ["claude", "codex", "omp"];', 'export const CLIENTS = ["claude", "codex"];')],
  },
  {
    id: "m1756-the-evals-section-is-not-checked-for-clients",
    mutant: "M1756",
    defect: "a release checks the clients of e2e-clients and not those of evals",
    killedBy: [EVALS_ONE],
    edits: [swap('export const CLIENT_SECTIONS = ["e2e-clients", "evals"];', 'export const CLIENT_SECTIONS = ["e2e-clients"];')],
  },
  {
    id: "m1757-a-client-is-exempt-without-a-decision-row",
    mutant: "M1757",
    defect: "the list of clients that a release lets be left out holds omp",
    killedBy: [EXEMPT_EMPTY, CLIENTS_ONE, EVALS_ONE],
    edits: [swap("export const CLIENTS_EXEMPT = [];", 'export const CLIENTS_EXEMPT = ["omp"];')],
  },
  {
    id: "m1758-the-exempt-list-is-ignored",
    mutant: "M1758",
    defect: "a client on the exempt list is still reported as missing",
    killedBy: [EXEMPT_ONLY_THAT],
    edits: [swap(" && !exempt.includes(client)", "")],
  },
  {
    id: "m1955-a-release-matrix-needs-no-tarball-entry",
    mutant: "M1955",
    defect: "verify stops requiring the tarball entry of the matrix section, so a release record that the publish job refuses passes verify --release",
    killedBy: [TARBALL_REQUIRED, BOTH_REQUIRED],
    edits: [swap('[...MATRIX_LEGS, "tarball", "skills-exclusion"]', '[...MATRIX_LEGS, "skills-exclusion"]')],
  },
  {
    id: "m1956-a-release-matrix-needs-no-skills-exclusion-guard",
    mutant: "M1956",
    defect: "verify stops requiring the skills-exclusion entry of the matrix section, so a release record that never ran the guard passes verify --release",
    killedBy: [GUARD_REQUIRED, BOTH_REQUIRED],
    edits: [swap('[...MATRIX_LEGS, "tarball", "skills-exclusion"]', '[...MATRIX_LEGS, "tarball"]')],
  },
  {
    id: "m1957-the-matrix-section-requires-only-the-legs",
    mutant: "M1957",
    defect: "the required names of the matrix section go back to the legs alone, as before this change",
    killedBy: [TARBALL_REQUIRED, GUARD_REQUIRED, BOTH_REQUIRED],
    edits: [swap("matrix: MATRIX_ENTRIES }", "matrix: MATRIX_LEGS }")],
  },
  {
    id: "m1963-the-owner-merge-list-omits-the-record-port",
    mutant: "M1963",
    defect: "e2e/clients/record-port.mjs, which writes the e2e sections of the release record, is not on the owner-merge list, so a change to it merges without the owner",
    killedBy: [ON_OWNER_MERGE],
    edits: [{ file: OWNER_LISTS, find: '    "e2e/clients/record-port.mjs",\n    "e2e/clients/run.mjs",', replace: '    "e2e/clients/run.mjs",' }],
  },
  {
    id: "m1964-the-gate-prefixes-omit-the-mutation-library",
    mutant: "M1964",
    defect: "tests/mutation/lib, which writes and judges the mutation section of the release record, is not a gate prefix of process-tooling, so a change to it does not change the gate digest",
    killedBy: [IN_GATE_DIGEST],
    edits: [{ file: GATE_PREFIXES, find: '    "tests/mutation/lib",\n    "tests/tools/release"\n', replace: '    "tests/tools/release"\n' }],
  },
  {
    id: "m1965-a-gate-prefix-names-a-workflow-file-that-does-not-exist",
    mutant: "M1965",
    defect: "the dead prefix .github/workflows/ci.yml is back among the gate prefixes of process-tooling and matches no tracked file",
    killedBy: [NO_DEAD_PREFIX],
    edits: [{ file: GATE_PREFIXES, find: '    ".omp/commands",\n    "e2e/clients/record-port.mjs",', replace: '    ".omp/commands",\n    ".github/workflows/ci.yml",\n    "e2e/clients/record-port.mjs",' }],
  },
  {
    id: "m1966-the-gate-prefixes-omit-the-release-integrity-tools",
    mutant: "M1966",
    defect: "tests/tools/release, which judges the record of a release candidate, is not a gate prefix of process-tooling, so a change to it does not change the gate digest",
    killedBy: [IN_GATE_DIGEST],
    edits: [{ file: GATE_PREFIXES, find: '    "tests/mutation/lib",\n    "tests/tools/release"\n', replace: '    "tests/mutation/lib"\n' }],
  },
  {
    id: "m2346-the-owner-merge-list-omits-the-judges-that-validate-release-loads",
    mutant: "M2346",
    defect: "tests/release/lib and tests/docs/lib, which the validate-release code loads to judge a release, are not on the owner-merge list, so a gutted problems.mjs merges without the owner",
    killedBy: [ON_OWNER_MERGE],
    edits: [{ file: OWNER_LISTS, find: '    "tests/{release,docs}/lib/**",\n', replace: "" }],
  },
  {
    id: "m2347-the-owner-merge-list-omits-the-e2e-client-checks",
    mutant: "M2347",
    defect: "the e2e client files that run.mjs and record-port.mjs import, checks.mjs and prove.mjs among them, are not on the owner-merge list, so a gutted check merges without the owner",
    killedBy: [ON_OWNER_MERGE],
    edits: [{ file: OWNER_LISTS, find: '    "e2e/clients/{calls,canary,checks,codex-trust,evidence,failed-seed,launch,prove,script,seed,setup}.mjs",\n', replace: "" }],
  },
  {
    id: "m2348-the-owner-merge-list-omits-the-eval-graders",
    mutant: "M2348",
    defect: "evals/cases, evals/graders and evals/starter, which evals/run.mjs imports to judge a release, are not on the owner-merge list, so a gutted grader merges without the owner",
    killedBy: [ON_OWNER_MERGE],
    edits: [{ file: OWNER_LISTS, find: '    "evals/{cases,graders,starter}/**",\n', replace: "" }],
  },
  {
    id: "m2349-the-owner-merge-list-omits-the-yaml-subset-reader",
    mutant: "M2349",
    defect: "tests/tools/secrets/readers/yaml-subset.mjs, which the mutation library imports, is not on the owner-merge list, so a change to it merges without the owner",
    killedBy: [ON_OWNER_MERGE],
    edits: [{ file: OWNER_LISTS, find: '    "tests/tools/secrets/readers/yaml-subset.mjs",\n', replace: "" }],
  },
  {
    id: "m2350-the-gate-prefixes-omit-the-live-e2e-judges",
    mutant: "M2350",
    defect: "e2e/live, whose shapes and scenarios the live run judges, is not a gate prefix of process-tooling, so a change to it does not change the gate digest",
    killedBy: [IN_GATE_DIGEST],
    edits: [{ file: GATE_PREFIXES, find: '    "e2e/live",\n', replace: "" }],
  },
  {
    id: "m2351-the-gate-prefixes-omit-the-sandbox-copy-helper",
    mutant: "M2351",
    defect: "tests/helpers/sandbox-copy.mjs, which a gate entry imports through the e2e scenarios, is not a gate prefix of process-tooling, so the base tooling copy leaves it out and a change to it does not change the gate digest",
    killedBy: [IN_GATE_DIGEST],
    edits: [{ file: GATE_PREFIXES, find: '    "tests/helpers/sandbox-copy.mjs",\n', replace: "" }],
  },
];
