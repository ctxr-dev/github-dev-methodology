const COPY = "tests/helpers/sandbox-copy.mjs";
const COPY_TEST = "tests/harness/sandbox-copy.test.mjs";

const swap = (file, find, replace) => ({ file, find, replace });
const killer = (file, test) => ({ file, test });

const LAUNCHER_HALF = killer(COPY_TEST, "the copied launcher reads the sentinel of the sandbox account whatever HOME, CALMER_HOME and the account database say (M156)");

const REPOSITORY = "tests/helpers/fake-gh/handlers/repository.mjs";
const REPOSITORY_DECLINE = killer("tests/harness/fake-gh/handlers.test.mjs", "a repository query that selects a pull request is left to the handler of that read and is never answered as a bare repository");

const DEFAULT_SITES = "export const DEFAULT_SITES = Object.freeze([NODE_LOOKUP_SITE, LAUNCHER_LOOKUP_SITE]);";
const LAUNCHER_LINE = "account=${shellQuoted(account)}\\n`";

export const rows = [
  { id: "m156-sandbox-copy-leaves-the-launcher-lookup", mutant: "M156", defect: "the sandbox copy does not rewrite the launcher lookup, so the launcher asks the account database of the host", killedBy: [LAUNCHER_HALF], edits: [swap(COPY, DEFAULT_SITES, "export const DEFAULT_SITES = Object.freeze([NODE_LOOKUP_SITE]);")] },
  { id: "m156-sandbox-copy-launcher-takes-home", mutant: "M156", defect: "the sandbox copy points the launcher at HOME and not at the sandbox account folder", killedBy: [LAUNCHER_HALF], edits: [swap(COPY, LAUNCHER_LINE, 'account=${HOME}\\n`')] },
  { id: "m740-repository-handler-claims-pull-request-reads", mutant: "M740", defect: "the repository handler of the fake gh answers a query that selects a pull request, so the handlers after it never serve the queue or the stack read", killedBy: [REPOSITORY_DECLINE], edits: [swap(REPOSITORY, "!PULL_REQUEST_FIELD.test(request.graphql.query) && ", "")] },
];
