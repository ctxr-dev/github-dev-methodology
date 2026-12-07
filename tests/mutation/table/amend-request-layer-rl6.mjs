const SCRIPTS = "plugins/calmer/skills/calmer/scripts";
const GUARD = `${SCRIPTS}/commands/validate-release/request-layer.mjs`;
const NODE_ID = `${SCRIPTS}/core/reviewers/node-id.mjs`;
const REVIEWER_IDS = `${SCRIPTS}/core/init/reviewer-ids.mjs`;
const PRODUCTION_PORTS = `${SCRIPTS}/bootstrap/production-ports.mjs`;

const GUARD_TEST = "tests/request/direct-gh-api.test.mjs";
const DOCTOR_TEST = "tests/reviewers/doctor-check.test.mjs";
const ANSWERS_TEST = "tests/init/reviewer-answers.test.mjs";
const CONTEXT_TEST = "tests/seams/context-transport.test.mjs";

const swap = (file, find, replace) => ({ file, find, replace });
const killer = (file, test) => ({ file, test });

const EVERY_FORM = killer(GUARD_TEST, "a direct gh api call is caught in every call form");
const ONE_PER_FILE = killer(GUARD_TEST, "each file with a direct call gives one problem, in file order");
const LOGIN_OWNER = killer(GUARD_TEST, "the login read is allowed in the file that owns it and nowhere else");
const OTHER_READ = killer(GUARD_TEST, "another direct read in the file that owns the login read is caught");
const OTHER_REFUSAL = killer(DOCTOR_TEST, "a refusal other than not found is a warning that carries the reason GitHub gave");
const UNKNOWN_NAME = killer(ANSWERS_TEST, "a name that GitHub does not know is stored without an id and the answer names the step that fixes it");
const LOCAL_HOST = killer(CONTEXT_TEST, "a repository with no host, or a local one, is read on github.com");
const SECOND_HOST = killer(CONTEXT_TEST, "the request transport names the host of the repository on a second host");

export const rows = [
  { id: "m960-the-release-check-finds-no-direct-call", mutant: "M960", defect: "the release check never finds a direct gh api call, so a read that skips the transport and the scheduler passes it", killedBy: [EVERY_FORM, ONE_PER_FILE], edits: [swap(GUARD, "[...source.matchAll(DIRECT_API)]", "[]")] },
  { id: "m961-the-login-exemption-holds-in-every-file", mutant: "M961", defect: "the release check lets any file read the login directly, so a second direct read can pass as the login read", killedBy: [LOGIN_OWNER], edits: [swap(GUARD, "LOGIN_READERS.includes(path) && LOGIN_READ.test(call)", "LOGIN_READ.test(call)")] },
  { id: "m962-the-login-file-may-make-any-direct-read", mutant: "M962", defect: "the release check lets the file that reads the login make every other direct read too", killedBy: [OTHER_READ], edits: [swap(GUARD, "LOGIN_READERS.includes(path) && LOGIN_READ.test(call)", "LOGIN_READERS.includes(path)")] },
  { id: "m963-the-release-check-knows-one-call-form", mutant: "M963", defect: "the release check looks for run( only, so a direct read through spawn or execFile passes it", killedBy: [EVERY_FORM], edits: [swap(GUARD, "(?:run|spawn|spawnSync|execFile|execFileSync)", "(?:run)")] },
  { id: "m964-every-refusal-is-no-id", mutant: "M964", defect: "the reviewer id read reports every refusal as GitHub giving no id, so a denied read is shown as an unknown name", killedBy: [OTHER_REFUSAL], edits: [swap(NODE_ID, "error?.status === 404 ? none :", "true ? none :")] },
  { id: "m965-init-keeps-an-id-that-was-never-read", mutant: "M965", defect: "init records a null id for a reviewer GitHub did not answer, so the entry is stored as identified and the step that fixes it is never named", killedBy: [UNKNOWN_NAME], edits: [swap(REVIEWER_IDS, "if (id !== null) ids.set(lookup.name, id);", "ids.set(lookup.name, id);")] },
  { id: "m966-a-local-repository-is-read-on-a-host-that-does-not-exist", mutant: "M966", defect: "the request transport of the context names the host local for a repository with no origin, so every read of it goes to a host that does not exist", killedBy: [LOCAL_HOST], edits: [swap(PRODUCTION_PORTS, 'found.host === "local" ? "github.com" : found.host', 'found.host === "never" ? "github.com" : found.host')] },
  { id: "m967-the-request-transport-ignores-the-host", mutant: "M967", defect: "the request transport of the context always reads github.com, so a repository on a second host is read on the wrong one", killedBy: [SECOND_HOST], edits: [swap(PRODUCTION_PORTS, "host: requestHost(identity())", 'host: "github.com"')] },
];
