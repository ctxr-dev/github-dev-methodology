const SCRIPTS = "plugins/calmer/skills/calmer/scripts";
const UPSTREAM = `${SCRIPTS}/providers/github/upstream.mjs`;
const PREVIEW = `${SCRIPTS}/core/contribute/preview.mjs`;
const SEND = `${SCRIPTS}/core/contribute/send.mjs`;
const DUPLICATES = `${SCRIPTS}/core/contribute/duplicates.mjs`;
const PR_TEMPLATE = "plugins/calmer/skills/calmer/assets/contribute/pr.md";
const CLONE = `${SCRIPTS}/core/contribute/clone.mjs`;
const PUSH_SCAN_FILE = `${SCRIPTS}/core/contribute/push-scan.mjs`;

const swap = (file, find, replace) => ({ file, find, replace });
const killer = (file, test) => ({ file, test });

const PRIVATE_STOP = killer("tests/contribute/preview.test.mjs", "a private string stops the preview with the kind and the place and stores nothing");
const PRIVATE_HIT = killer("tests/contribute/send-preview.test.mjs", "a hit of the private check stops the preview and stores nothing");
const COMMIT_STOP = killer("tests/contribute/preview.test.mjs", "a commit that fails the identity, date or trailer check stops the preview with the amend line and stores nothing");
const PUSH_TO_FORK = killer("tests/contribute/upstream-fork-push.test.mjs", "a push puts the previewed commit on the branch of the fork with one plain command, and a rerun pushes nothing");
const NO_UNLISTED_REMOTE = killer("tests/contribute/upstream-fork-push.test.mjs", "no push of the adapter forces, skips a hook or names an unlisted remote");
const HEAD_OWNER = killer("tests/contribute/upstream-writes.test.mjs", "a pull request is posted with the head owner, the draft flag and maintainer edits, and no label");
const PREVIEW_NO_WRITE = killer("tests/contribute/send-preview.test.mjs", "a fix preview proves red and green, stores one preview and makes no public write");
const ISSUE_PREVIEW_NO_WRITE = killer("tests/contribute/send-preview.test.mjs", "an issue preview needs no clone, no record and no fork and makes no write");
const AI_LINE_IN_BODY = killer("tests/contribute/body.test.mjs", "a pull request body has every section, the proof lines, the record and the AI line");
const AI_LINE_IN_TEMPLATES = killer("tests/contribute/templates.test.mjs", "both asset templates carry the AI line as a line of its own");
const FAILED_SEARCH_STOPS = killer("tests/contribute/flow.test.mjs", "a failed search stops the entry as an error with no write");
const FAILED_SEARCH_TRUSTS_NO_HIT = killer("tests/contribute/entry.test.mjs", "a failed search stops the flow and no hit is trusted");
const INCOMPLETE_SEARCH = killer("tests/contribute/upstream-reads.test.mjs", "a failed search rejects and an incomplete answer is refused as not clean");
const SIGNING_OFF = killer("tests/contribute/clone.test.mjs", "a global config that turns signing on still gives an unsigned commit with the noreply identity in a managed clone");
const SECRET_IN_MESSAGE_STOP = killer("tests/contribute/push-scan.test.mjs", "checkContribution refuses a pull whose commit message holds a token, with every switch on");
const SECRET_IN_DIFF_STOP = killer("tests/contribute/push-scan.test.mjs", "checkContribution refuses a pull whose diff holds a token on an added line, with every switch on");
const LIMITED_MASKER_STOP = killer("tests/contribute/push-scan.test.mjs", "a masker that has not loaded its full pattern list stops the scan before any commit is read");
const UNREADABLE_COMMIT_STOP = killer("tests/contribute/push-scan.test.mjs", "a read that git fails never passes as clean");
const MISSING_COMMIT_STOP = killer("tests/contribute/push-scan.test.mjs", "a commit that git cannot find never passes as clean");

const PRIVATE_CHECK = "if (!privates.ok) lines.push(privateStringsReason(privates));";
const COMMIT_CHECK = "if (facts.mode === \"pull\") lines.push(...checkCommits({ ...checks, base: facts.baseTip, head: facts.headSha }).lines);";
const SECRET_SCAN = "if (facts.mode === \"pull\") lines.push(...(await scanCommits({ ...checks, commits: facts.commits ?? [] })));";
const MASKER_LOADED = "if (!(await loaded(masker))) return [CANNOT_RUN];";
const UNCHECKED_RANGE = "const unchecked = outcome.unreadable || outcome.tooLarge || outcome.binaryMerge;";
const PUSH_REMOTE = "\"push\", \"--porcelain\", REMOTE,";
const POST_HEAD = "head: `${login}:${branch}`, base, draft,";
const PREVIEW_RETURN = "return issueOnly ? previewIssue({ deps, pre, key, text }) : previewPull({ deps, pre, key, text });";
const AI_LINE = "Assisted by {assistant}.\n";
const SEARCH_FAILURE = "return { ok: false, reason: reasonOf(error) };";
const INCOMPLETE_ANSWER = "body.incomplete_results === true";
const SIGNING_SETTING = "[\"commit.gpgsign\", \"false\"]";

export const rows = [
  { id: "m214-the-private-strings-check-is-skipped", mutant: "M214", defect: "a contribution is previewed, and so sent, without the private-strings check over its diff, messages, branch and text", killedBy: [PRIVATE_STOP, PRIVATE_HIT], edits: [swap(PREVIEW, PRIVATE_CHECK, PRIVATE_CHECK.replace("!privates.ok", "false"))] },
  { id: "m214-the-commit-check-is-skipped", mutant: "M214", defect: "a contribution is previewed, and so sent, without the identity, signature, date and trailer check of every commit it pushes", killedBy: [COMMIT_STOP], edits: [swap(PREVIEW, COMMIT_CHECK, COMMIT_CHECK.replace("facts.mode === \"pull\"", "false"))] },
  { id: "m214-the-secret-scan-of-the-commits-is-skipped", mutant: "M214", defect: "a contribution is previewed, and so sent, without the secret scan of every commit message and every added line that it pushes", killedBy: [SECRET_IN_MESSAGE_STOP, SECRET_IN_DIFF_STOP], edits: [swap(PREVIEW, SECRET_SCAN, SECRET_SCAN.replace("facts.mode === \"pull\"", "false"))] },
  { id: "m214-a-masker-without-its-pattern-list-passes-the-commits", mutant: "M214", defect: "the secret scan of the commits goes on with a masker that has not loaded its full pattern list, so every commit passes as clean", killedBy: [LIMITED_MASKER_STOP], edits: [swap(PUSH_SCAN_FILE, MASKER_LOADED, MASKER_LOADED.replace("!(await loaded(masker))", "false"))] },
  { id: "m214-a-commit-that-git-cannot-read-passes-the-secret-scan", mutant: "M214", defect: "a range of commits that git cannot read gives no finding and no stop, so the secret scan passes what it did not read", killedBy: [UNREADABLE_COMMIT_STOP], edits: [swap(PUSH_SCAN_FILE, UNCHECKED_RANGE, UNCHECKED_RANGE.replace("outcome.unreadable || ", ""))] },
  { id: "m214-a-range-that-git-cannot-find-passes-the-secret-scan", mutant: "M214", defect: "a commit that git cannot find gives no finding and no stop, so the secret scan passes what it did not read", killedBy: [MISSING_COMMIT_STOP], edits: [swap(PUSH_SCAN_FILE, UNCHECKED_RANGE, UNCHECKED_RANGE.replace("outcome.tooLarge || ", ""))] },
  { id: "m215-the-push-goes-to-origin-instead-of-the-fork", mutant: "M215", defect: "the push names the origin remote, which is the upstream, instead of the fork remote", killedBy: [PUSH_TO_FORK, NO_UNLISTED_REMOTE], edits: [swap(UPSTREAM, PUSH_REMOTE, PUSH_REMOTE.replace("REMOTE", "\"origin\""))] },
  { id: "m216-the-pull-request-head-has-no-owner", mutant: "M216", defect: "the pull request is posted with the bare branch as its head, so it names no fork owner", killedBy: [HEAD_OWNER], edits: [swap(UPSTREAM, POST_HEAD, "head: branch, base, draft,")] },
  { id: "m217-the-preview-makes-the-fork", mutant: "M217", defect: "a preview makes the fork of the upstream, which is a public write before the user said yes", killedBy: [PREVIEW_NO_WRITE, ISSUE_PREVIEW_NO_WRITE], edits: [swap(SEND, PREVIEW_RETURN, `await deps.upstream.fork();\n  ${PREVIEW_RETURN}`)] },
  { id: "m218-the-ai-line-is-dropped-from-the-pull-request", mutant: "M218", defect: "the pull request template has no line that says an AI assistant helped", killedBy: [AI_LINE_IN_BODY, AI_LINE_IN_TEMPLATES], edits: [swap(PR_TEMPLATE, AI_LINE, "")] },
  { id: "m219-a-failed-search-is-read-as-no-duplicate", mutant: "M219", defect: "a duplicate search that failed lets the flow go on as if no duplicate was found", killedBy: [FAILED_SEARCH_STOPS, FAILED_SEARCH_TRUSTS_NO_HIT], edits: [swap(DUPLICATES, SEARCH_FAILURE, "void reasonOf(error);")] },
  { id: "m219-an-incomplete-search-answer-is-read-as-clean", mutant: "M219", defect: "a search that GitHub marks as incomplete is taken for a complete and clean answer", killedBy: [INCOMPLETE_SEARCH], edits: [swap(UPSTREAM, INCOMPLETE_ANSWER, INCOMPLETE_ANSWER.replace("=== true", "=== \"never\""))] },
  { id: "m220-the-managed-clone-keeps-the-signing-of-the-user", mutant: "M220", defect: "the managed clone no longer switches commit signing off, so a global signing setting signs the commits of a contribution", killedBy: [SIGNING_OFF], edits: [swap(CLONE, SIGNING_SETTING, SIGNING_SETTING.replace("\"false\"", "\"true\""))] },
];
