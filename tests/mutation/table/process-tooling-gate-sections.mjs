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
];
