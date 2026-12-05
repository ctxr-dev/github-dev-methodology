const SCRIPTS = "plugins/calmer/skills/calmer/scripts";
const UPSTREAM = `${SCRIPTS}/providers/github/upstream.mjs`;
const PREVIEW = `${SCRIPTS}/core/contribute/preview.mjs`;
const SEND = `${SCRIPTS}/core/contribute/send.mjs`;
const DUPLICATES = `${SCRIPTS}/core/contribute/duplicates.mjs`;
const PR_TEMPLATE = "plugins/calmer/skills/calmer/assets/contribute/pr.md";
const CLONE = `${SCRIPTS}/core/contribute/clone.mjs`;
const PUSH_SCAN_FILE = `${SCRIPTS}/core/contribute/push-scan.mjs`;
const SCAN_DEDUP_FILE = `${SCRIPTS}/core/contribute/scan-dedup.mjs`;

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
const OVERLAP_TEST = "tests/contribute/push-scan-overlap.test.mjs";
const ONE_LINE_MESSAGE = killer(OVERLAP_TEST, "two rules that hit one token in a commit message give one line named by the lower tier");
const ONE_LINE_DIFF = killer(OVERLAP_TEST, "a hit that only overlaps the token with a wider span still gives one line");
const ONE_LINE_ON_TIE = killer(OVERLAP_TEST, "two rules that hit one token on a diff line give one line named by the lower rule id on a tie");
const CAP_COUNTS_SECRETS = killer(OVERLAP_TEST, "the five-line cap counts secrets, not hits");
const TOUCHING_HITS = killer(OVERLAP_TEST, "hits that only touch end to end are two secrets");
const SPANS_EVERY_HIT = killer(OVERLAP_TEST, "a collapsed secret spans every hit that joined it");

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
const SCAN_DEDUP_USE = "masker: onePerSecret(masker),";
const DEDUP_ORDER = "const outranks = (a, b) => a.tier - b.tier || (a.rule < b.rule ? -1 : 1);";
const DEDUP_BREAK = "if (cluster.length > 0 && hit.start >= reach) {";
const DEDUP_END = "  const end = cluster.reduce((high, hit) => Math.max(high, hit.end), 0);";
const APPLY = `${SCRIPTS}/core/contribute/apply.mjs`;
const PULLS_CLOSED_GUARD = "if (preview.mode !== \"issue\" && pre.mode === \"issue\") return pullsClosedStop(pre);";
const PULLS_CLOSED_AFTER_PREVIEW = killer("tests/contribute/apply-pulls-closed.test.mjs", "U4: pull requests that close after the preview stop the apply before the fork, the push and the pull request");
const ISSUE_AFTER_PULLS_CLOSE = killer("tests/contribute/apply-pulls-closed.test.mjs", "U4: an issue preview is still sent when the pull requests close after it");
const START = `${SCRIPTS}/core/contribute/start.mjs`;
const OPEN_FILTER = "record.state === \"opened\" && record.id !== id && held.has(record.key)";
const OPEN_WARNS = killer("tests/contribute/start-opened.test.mjs", "L4: a start while another contribution is open warns once, names it and still starts");
const OPEN_NOT_ITSELF = killer("tests/contribute/start-opened.test.mjs", "L4: no warning when no other contribution is open, and a restart of the open one does not warn about itself");
const DONE_NOT_OPEN = killer("tests/contribute/start-opened.test.mjs", "L4: a merged, a closed and a handed-off contribution are not open");
const RELEASED_NOT_OPEN = killer("tests/contribute/start-opened.test.mjs", "L4: a contribution whose record still says opened but whose lease was released is not open");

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
  { id: "m315-the-scan-lists-one-line-per-hit", mutant: "M315", defect: "the secret scan of the commits hands every raw hit on, so one token that several rules hit is listed once for each rule", killedBy: [ONE_LINE_MESSAGE, ONE_LINE_DIFF, CAP_COUNTS_SECRETS], edits: [swap(PUSH_SCAN_FILE, SCAN_DEDUP_USE, "masker,")] },
  { id: "m315-the-higher-tier-names-the-secret", mutant: "M315", defect: "a secret that rules of two tiers hit is named by the tier 2 rule and not the tier 1 rule", killedBy: [ONE_LINE_MESSAGE], edits: [swap(SCAN_DEDUP_FILE, DEDUP_ORDER, DEDUP_ORDER.replace("a.tier - b.tier", "b.tier - a.tier"))] },
  { id: "m315-the-higher-rule-id-names-the-secret", mutant: "M315", defect: "a secret that two rules of one tier hit is named by the higher rule id and not the lower one", killedBy: [ONE_LINE_ON_TIE], edits: [swap(SCAN_DEDUP_FILE, DEDUP_ORDER, DEDUP_ORDER.replace("-1 : 1", "1 : -1"))] },
  { id: "m315-hits-that-only-touch-are-one-secret", mutant: "M315", defect: "two hits where one starts at the end of the other are collapsed into one secret", killedBy: [TOUCHING_HITS], edits: [swap(SCAN_DEDUP_FILE, DEDUP_BREAK, DEDUP_BREAK.replace(">=", ">"))] },
  { id: "m315-a-secret-ends-with-its-first-hit", mutant: "M315", defect: "a collapsed secret ends where its first hit ends, so a longer hit that overlaps it is cut short", killedBy: [SPANS_EVERY_HIT], edits: [swap(SCAN_DEDUP_FILE, DEDUP_END, "  const end = first.end;")] },
  { id: "m550-closed-pull-requests-do-not-stop-the-apply", mutant: "M550", defect: "pull requests that closed after the preview do not stop the apply of a pull request, so the fork and the push are made before the pull request is refused", killedBy: [PULLS_CLOSED_AFTER_PREVIEW], edits: [swap(APPLY, PULLS_CLOSED_GUARD, PULLS_CLOSED_GUARD.replace("preview.mode !== \"issue\" && pre.mode === \"issue\"", "false"))] },
  { id: "m550-closed-pull-requests-stop-an-issue-apply", mutant: "M550", defect: "pull requests that closed after the preview stop the apply of an issue too, which the project still takes", killedBy: [ISSUE_AFTER_PULLS_CLOSE], edits: [swap(APPLY, PULLS_CLOSED_GUARD, PULLS_CLOSED_GUARD.replace("preview.mode !== \"issue\" && ", ""))] },
  { id: "m551-an-open-contribution-gives-no-warning", mutant: "M551", defect: "a start while another contribution is open prints no warning", killedBy: [OPEN_WARNS], edits: [swap(START, OPEN_FILTER, "false")] },
  { id: "m551-a-contribution-warns-about-itself", mutant: "M551", defect: "a restart of the open contribution warns about the contribution itself", killedBy: [OPEN_NOT_ITSELF], edits: [swap(START, OPEN_FILTER, "record.state === \"opened\" && held.has(record.key)")] },
  { id: "m551-a-finished-contribution-counts-as-open", mutant: "M551", defect: "a merged, closed or handed-off contribution is warned about as open", killedBy: [DONE_NOT_OPEN], edits: [swap(START, OPEN_FILTER, "record.state !== \"started\" && record.id !== id && held.has(record.key)")] },
  { id: "m551-a-released-lease-counts-as-open", mutant: "M551", defect: "a contribution whose lease was released after the maintainers closed it is still warned about as open", killedBy: [RELEASED_NOT_OPEN], edits: [swap(START, OPEN_FILTER, "record.state === \"opened\" && record.id !== id")] },
];
