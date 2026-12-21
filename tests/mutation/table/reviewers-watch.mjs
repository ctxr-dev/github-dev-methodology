const SCRIPTS = "plugins/calmer/skills/calmer/scripts";
const PEOPLE = `${SCRIPTS}/core/reviewers/people.mjs`;
const FACTS = `${SCRIPTS}/core/reviewers/facts.mjs`;
const PLAN = `${SCRIPTS}/core/reviewers/plan.mjs`;
const RUN = `${SCRIPTS}/core/reviewers/run.mjs`;
const REQUESTS = `${SCRIPTS}/providers/github/review-requests.mjs`;
const REQUEST_COMMAND = `${SCRIPTS}/commands/pr-request-reviews.mjs`;
const SETTINGS = `${SCRIPTS}/core/reviewers/settings.mjs`;
const QUEUE = `${SCRIPTS}/core/reviewers/review-queue.mjs`;
const LOOP = `${SCRIPTS}/core/watch/loop.mjs`;
const WATCH_STACK = `${SCRIPTS}/core/watch/stack.mjs`;
const WATCH_LINE = `${SCRIPTS}/core/watch/line.mjs`;
const WATCH_COMMAND = `${SCRIPTS}/commands/pr-watch.mjs`;
const WATCH_INPUTS = `${SCRIPTS}/core/reviewers/context.mjs`;
const CLOSED = `${SCRIPTS}/core/reviewers/closed-contribution.mjs`;
const PROVIDER_SNAPSHOT = `${SCRIPTS}/providers/github/snapshot.mjs`;

const PEOPLE_TEST = "tests/reviewers/people.test.mjs";
const FACTS_TEST = "tests/reviewers/facts.test.mjs";
const SNAPSHOT_TEST = "tests/reviewers/snapshot.test.mjs";
const PLAN_TEST = "tests/reviewers/plan.test.mjs";
const RUN_TEST = "tests/reviewers/run.test.mjs";
const REQUESTS_TEST = "tests/reviewers/review-requests.test.mjs";
const SCENARIOS_TEST = "tests/reviewers/fake-gh-scenarios.test.mjs";
const SWITCH_TEST = "tests/reviewers/review-switch.test.mjs";
const QUEUE_TEST = "tests/reviewers/review-queue.test.mjs";
const WATCH_ERRORS_TEST = "tests/reviewers/watch-errors.test.mjs";
const CLOSED_TEST = "tests/reviewers/closed-contribution.test.mjs";
const SOURCES_TEST = "tests/reviewers/sources.test.mjs";
const READERS_TEST = "tests/reviewers/readers.test.mjs";

const swap = (file, find, replace) => ({ file, find, replace });
const killer = (file, test) => ({ file, test });
const IDENTITY = `${SCRIPTS}/core/reviewers/identity.mjs`;
const BOUNDARY_NAMES = killer("tests/reviewers/snapshot.test.mjs", "a bot is named login[bot] and a team org/slug in every part of the snapshot, although GitHub sends the bare login and the bare slug");
const QUERY_ASKS_ORGANISATION = killer("tests/reviewers/snapshot.test.mjs", "the query is one string that names the fields the snapshot reads");
const TEAM_REQUEST_FAKE = killer("tests/reviewers/fake-gh-scenarios.test.mjs", "a team that stays a team is requested by slug and never expanded");
const BOT_REQUEST_FAKE = killer("tests/reviewers/fake-gh-scenarios.test.mjs", "the same bot is requested when the native rule is off");
const BOT_IS_NOT_PERSON = killer("tests/reviewers/run.test.mjs", "a person who has the login of a wanted bot does not stand for the bot");
const IDENTITY_NAMES = killer("tests/reviewers/identity.test.mjs", "an identity is the kind and the lower-case name, and a bot ignores its suffix");
const IDENTITY_TEAM = killer("tests/reviewers/identity.test.mjs", "a team is named org/slug once, and a missing org leaves the slug as it is");
const PULL_STATE_TEST = "tests/reviewers/watch-pull-state.test.mjs";
const LOOP_TEST = "tests/reviewers/watch.test.mjs";
const QUEUE_EXIT = `${SCRIPTS}/core/watch/queue-exit.mjs`;
const PULL_LEASE = `${SCRIPTS}/core/watch/pull-lease.mjs`;
const MERGED_SNAPSHOT = killer(PULL_STATE_TEST, "the provider snapshot of a merged pull request says merged and of a closed one says closed, with the value that status gives");
const QUERY_ASKS_STATE = killer(PULL_STATE_TEST, "the query that reads the snapshot asks for the merged and the closed state of the pull request");
const WATCH_MERGES = killer(PULL_STATE_TEST, "pr watch follows a queued pull request until it is merged and then ends with exit 0");
const WATCH_CLOSES = killer(PULL_STATE_TEST, "pr watch ends with exit 0 on a closed pull request instead of asking for a merge");
const WATCH_LEAVES = killer(PULL_STATE_TEST, "pr watch exits 1 with left_queue when a queued pull request is open and out of the queue on two reads in a row");
const ONE_GAP_IS_NO_LEAVE = killer(PULL_STATE_TEST, "one read without a queue entry between a queued read and a merged read is not a left queue");
const NEVER_QUEUED = killer(PULL_STATE_TEST, "a pull request that was never queued is not a left queue");
const AGENT_TURN_ENDS = killer(PULL_STATE_TEST, "a red check on the pull request of the lease ends the watch at once, on the turn of the agent");
const AGENT_TURN_LINE = killer(PULL_STATE_TEST, "the line of a red on the agent's own turn names no person to wait for, and no still-waiting line follows");
const FOREIGN_LEASE = killer(PULL_STATE_TEST, "a lease of the folder that belongs to another pull request is no lease of the watched one");
const LOOKUP_FAILS = killer(PULL_STATE_TEST, "a lease whose pull request cannot be looked up hands the red to the user and not to the agent");
const LOOP_AGENT_TURN = killer(LOOP_TEST, "the turn of the agent ends the watch at once with the exit of attention, because waiting on it would never end");
const LOOKUP_ONCE = killer(PULL_STATE_TEST, "the pull request of the lease is looked up once for the whole watch, not on every poll");

const NO_ID = killer(PEOPLE_TEST, "C207: an entry with no id is unavailable");
const DOCTOR = `${SCRIPTS}/core/doctor-checks/reviewers-watch.mjs`;
const DOCTOR_TEST = "tests/reviewers/doctor-check.test.mjs";
const DOCTOR_NO_ID = killer(DOCTOR_TEST, "C207: an entry with no id is red and names the step that stores the id");
const DOCTOR_CHANGED = killer(DOCTOR_TEST, "a changed id is red and names both ids and the step");
const FAILED_READ = [
  killer(FACTS_TEST, "a member or collaborator is read once: write counts, read does not, a missing or failed read is unreadable"),
  killer(SNAPSHOT_TEST, "C203: a failed permission read makes the thread unavailable and never outsider text"),
];
const EDITED = [
  killer(FACTS_TEST, "a bot comment edited by another actor, or whose edit cannot be read, is top"),
  killer(SNAPSHOT_TEST, "C214: a bot thread's severity comes from its first comment through the map"),
];
const UNION_PLAN = killer(PLAN_TEST, "a repo layer that names a lead with when always puts that person in the request, and union is always true");
const PUSH_RECORDED = killer(SNAPSHOT_TEST, "R2-RQ-3: the recorded push time is the latest force push or check suite of this head, null with none, and a commit date never counts");
const PUSH_QUERY_FIELDS = killer(SNAPSHOT_TEST, "the query is one string that names the fields the snapshot reads");
const UNION_RUN = killer(RUN_TEST, "every gap request carries union true, so dropping union fails here");
const UNION_REQUESTS = killer(REQUESTS_TEST, "forces union true even when the caller omits it");
const UNION_SCENARIO = killer(SCENARIOS_TEST, "a code owner that arrives 1 s after ready stays requested");
const SWITCH_OFF = killer(SWITCH_TEST, "with review.enabled false the command exits 0, says that review is off and makes no provider call");
const EVERY_ROW_READ = killer(READERS_TEST, "every registry row of review-people.json has a reader in the scripts");
const QUEUE_SIXTH = killer(QUEUE_TEST, "the sixth waiting pull request gets one warning line that names the count, the limit and the key and asks once");
const QUEUE_SILENT = killer(QUEUE_TEST, "below the limit, with the limit off and with a count that is no whole number there is no line");
const BOUNDED_ERROR = killer(WATCH_ERRORS_TEST, "a bounded watch whose every read fails ends with exit 1 and the error, never with a silent exit 3");
const NO_SECOND_PRODUCER = killer(SOURCES_TEST, "the sources of core/watch and of the closed contribution compute neither event nor needs_you");
const CLOSED_VIA_ATTENTION = killer(CLOSED_TEST, "the watch hands attention a snapshot whose queue is closed, and the real attention answers closed, no hand-over, exit 0");
const CLOSED_NOTICED = killer(CLOSED_TEST, "a contribution that is closed while the watch runs is noticed on the poll that follows");

const ACCESS_FAILED = "  if (permission === undefined || permission === null) return { writeAccess: false, unreadable: true };";
const EDIT_RULE = "  return editedByAnother ? TOP : severityOf(firstComment.body, severityMap);";
const UNREADABLE_EDIT = "  if (!readable) return TOP;";
const OWNER_ASSOCIATION = 'if (association === "owner") return { writeAccess: true, unreadable: false };';
const OWNER_OR_MEMBER_ASSOCIATION = 'if (association === "owner" || association === "member") return { writeAccess: true, unreadable: false };';
const MEMBER_WRITE_TEST = killer(SNAPSHOT_TEST, "C171: a member with read access is not write, a member with write is, and an owner needs no read");

const WATCH_STACK_TEST = "tests/reviewers/watch-stack.test.mjs";
const STACK_ASKED = killer(WATCH_STACK_TEST, "F025: the watch reads the stack with every poll");
const STACK_ONCE = [
  killer(WATCH_STACK_TEST, "F025: the stack is announced on the first poll and again only when the place in it changes"),
  killer(WATCH_STACK_TEST, "F025: calmer pr watch prints the place in the stack before the first event line, once, and never a title"),
];
const STACK_DROPPED_ONCE = killer(WATCH_STACK_TEST, "F025: a stack that cannot be read never fails the watch: it is dropped once, said once, and the polls go on");
const WATCH_QUEUE_TEST = "tests/reviewers/watch-queue.test.mjs";
const QUEUE_PLACE_LINE = [
  killer(WATCH_QUEUE_TEST, "CHB-2: a line carries the queue position, and a line that is not in the queue carries no position key"),
  killer(WATCH_QUEUE_TEST, "CHB-2: a new position is a new tuple, the same position is not"),
  killer(WATCH_QUEUE_TEST, "CHB-2: the watch prints a line each time the position changes and keeps watching until merged"),
];
const QUEUE_PLACE_TEXT = killer(WATCH_QUEUE_TEST, "CHB-2: calmer pr watch says queued, position N");
const SAME_SETTINGS = [
  killer("tests/reviewers/context.test.mjs", "the review mode set in the config reaches the policy that attention reads"),
  killer("tests/reviewers/context.test.mjs", "pr watch, status and pr round read the same settings, so no setting reaches one of them only"),
];
const HISTORY_TEST = "tests/reviewers/snapshot-history.test.mjs";
const REPLACED_ASKED = killer(HISTORY_TEST, "OA-5: the query reads the commit that a force push replaced, with its rollup state");
const ROUNDS_TEST = "tests/reviewers/snapshot-history-rounds.test.mjs";
const ROUNDS_OPTIONAL = killer(ROUNDS_TEST, "older heads where only an optional check failed do not spend the CI cap, a required failure does");
const ROUNDS_UNREAD = killer(ROUNDS_TEST, "a red head whose checks were not read or were cut off still counts, because a required failure cannot be ruled out");
const ROUNDS_OUTSIDER = killer(ROUNDS_TEST, "a changes-requested review from an outsider does not spend the review cap, one from a writer or a bot does");
const ROUNDS_QUERY = killer(ROUNDS_TEST, "the query reads the checks of the recent commits and of a replaced head with their required flag");
const REPLACED_KEPT = killer(HISTORY_TEST, "OA-5: a red head that a force push replaced stays counted, a green or unreadable one does not");
const REPLACED_NOT_HEAD = killer(HISTORY_TEST, "OA-5: the head under watch is never listed as a replaced red head, so the round count adds it once");
const DIGEST_OF_LAST = killer(HISTORY_TEST, "an edit to the last comment changes the digest, and an earlier comment does not count");

const OVERRIDES_TEST = "tests/reviewers/overrides.test.mjs";
const OVERRIDE_WATCH = killer(OVERRIDES_TEST, "pr watch: an open top-severity gate thread blocks until the user logs an override for it, which the next read honours");
const OVERRIDE_OTHER_PULL = killer(OVERRIDES_TEST, "pr watch: an override logged for another pull request does not clear the thread");
const OVERRIDE_REQUEST = killer(OVERRIDES_TEST, "pr request-reviews: a gate bot whose thread the user overrode and that stayed silent is asked again, and is not without the override");
const OVERRIDE_INPUTS = killer(OVERRIDES_TEST, "the review inputs hand attention the overrides logged for the pull request under watch and for no other");
const OVERRIDE_INJECTED = killer(OVERRIDES_TEST, "overrides that an injected policy already names stay, joined by the logged ones without a repeat");
const OVERRIDE_NO_STORE = killer(OVERRIDES_TEST, "a runtime with no home or no atomic store reads no overrides, even when a log exists in its home");
const TEAM_WAITS = killer("tests/reviewers/snapshot-team-outcomes.test.mjs", "a team that was asked and has not answered keeps the pull request waiting, never ready");
const TEAM_NOT_ASKED_AGAIN = killer("tests/reviewers/snapshot-team-outcomes.test.mjs", "a stale team approval is not asked again while the team is already asked on this head");
const TEAM_READ_BACK = killer("tests/reviewers/snapshot-team-outcomes.test.mjs", "a repeated apply sees the team request on GitHub and does not send it again");
const TEAM_ROW = killer("tests/reviewers/snapshot.test.mjs", "requests since ready: a team, a person, a removed request and the time of each come from the timeline");
const TEAM_COUNTS_ONCE = killer("tests/reviewers/plan.test.mjs", "a team that the snapshot lists as a requested row and as a requested team counts once toward the 15 pending requests");
const SEEN_KEPT = killer("tests/reviewers/first-seen.test.mjs", "a head that an earlier process saw keeps its first-seen time, so the 15-minute windows can close across bounded calls");
const SEEN_NEW_HEAD = killer("tests/reviewers/first-seen.test.mjs", "a new head starts a new clock and drops the file of the old head");
const SEEN_EARLIER = killer("tests/reviewers/first-seen.test.mjs", "a push time that GitHub holds and that is older than the first sighting is kept");
const SEEN_TWO_PULLS = killer("tests/reviewers/first-seen.test.mjs", "two pull requests keep two clocks");
const SEEN_WIRED = killer("tests/reviewers/first-seen.test.mjs", "pr watch: the second bounded call reads the push time that the first call recorded");
const FIRST_SEEN = `${SCRIPTS}/core/reviewers/first-seen.mjs`;
const PR_WATCH = `${SCRIPTS}/commands/pr-watch.mjs`;
const PEOPLE_STOPS = killer("tests/reviewers/people-wait.test.mjs", "when only a person is asked the watch prints the waiting line, releases the lease once and stops with exit 0");
const PEOPLE_TEAM = killer("tests/reviewers/people-wait.test.mjs", "a team that was asked counts as people");
const PEOPLE_QUEUE = killer("tests/reviewers/people-wait.test.mjs", "a queued pull request keeps the watch polling even while a person is asked");
const PEOPLE_BOT = killer("tests/reviewers/people-wait.test.mjs", "a gate bot inside its window keeps the watch polling even while a person is asked too");
const PEOPLE_NO_LEASE = killer("tests/reviewers/people-wait.test.mjs", "no lease means nothing to release and the line is still printed");
const PEOPLE_OTHER_PULL = killer("tests/reviewers/people-wait.test.mjs", "a lease that belongs to another pull request is not released");
const PEOPLE_FAILED = killer("tests/reviewers/people-wait.test.mjs", "a release that fails is shown and its exit code ends the watch");
const PEOPLE_JSON = killer("tests/reviewers/people-wait.test.mjs", "json events end the same way and print no extra words");
const PEOPLE_COPY = killer("tests/reviewers/people-wait-copy.test.mjs", "the line that the watch prints when only people remain is an item of the approved copy, byte for byte");
const PEOPLE_TEXT = "plugins/calmer/skills/calmer/assets/documents/reviewers-watch/people-wait.json";
const PEOPLE_WAIT = `${SCRIPTS}/core/watch/people-wait.mjs`;
const WATCH_LOOP = `${SCRIPTS}/core/watch/loop.mjs`;
const WIRING_TEST = "tests/reviewers/first-seen-wrap.test.mjs";
const WATCH_JSON_TEST = "tests/reviewers/watch-json.test.mjs";
const UNASKED_TEST = "tests/reviewers/people-wait-unasked.test.mjs";
const INFRA_TEST = "tests/reviewers/snapshot-failure-class.test.mjs";
const WRAP_ONCE = killer(WIRING_TEST, "a second wrap of the same host returns that host, so pr watch does not stack clocks");
const NULL_HOST = killer(WIRING_TEST, "a context without a change host keeps it null");
const JSON_ONLY = killer(WATCH_JSON_TEST, "pr watch with the global --json prints only JSON on stdout, one envelope at the end");
const EVENTS_ONLY = killer(WATCH_JSON_TEST, "pr watch with --events prints one JSON object per change and no text");
const UNASKED_IS_AGENT = killer(UNASKED_TEST, "a configured person nobody asked is the agent's turn: exit 3, the lease is kept, no nothing-for-you line");
const ASKED_IS_PEOPLE = killer(UNASKED_TEST, "a person who was asked is still the people-only wait: exit 0 and the lease is released");
const INFRA_CLASSES = killer(INFRA_TEST, "a timed out or cancelled run is an infrastructure class and carries its attempt");
const FAILURES_STAY_PLAIN = killer(INFRA_TEST, "a failed run is a test class, a green and a running run have none");
const JSON_RELEASE = killer(WATCH_JSON_TEST, "a lease release that fails under --json is told on stderr and leaves stdout as JSON only");
const UPSTREAM_SPELLINGS = killer(CLOSED_TEST, "a contribution on the upstream is a contribution on any spelling of its host and by the former name of its repository");
const LOOKALIKES = killer(CLOSED_TEST, "a pull request on a host or in a repository that only looks like the upstream is no contribution");
const CLOSED_CHECK = "if (!isUpstream(ref) || !isUpstream(ctx.identity)) return null;";
const ALL_PARTIES = killer("tests/reviewers/people-wait-parties.test.mjs", "when two people and a team hold the pull request the line names all three and the oldest request");
const ALL_PARTIES_WATCH = killer("tests/reviewers/people-wait-parties.test.mjs", "pr watch prints every waiting party and the oldest time when it ends on people");
const NULL_RECORD = killer("tests/reviewers/first-seen-robust.test.mjs", "a record that holds null is replaced, so the clock heals and the watch goes on");
const FOLDER_AT_RECORD = killer("tests/reviewers/first-seen-robust.test.mjs", "a folder where the record belongs leaves the per-process clock in place and does not stop the watch");
const OLD_RECORDS = killer("tests/reviewers/first-seen-robust.test.mjs", "a record that no sighting wrote for 30 days is removed at the next first sighting of a head, and a younger one stays");
const READ_KEEPS_RECORD = killer("tests/reviewers/first-seen-robust.test.mjs", "a record that is read and not written is not swept by a sighting of its own head");
export const rows = [
  { id: "m60-an-entry-with-no-id-counts-as-available", mutant: "M60", defect: "a reviewer entry with no id counts as available", killedBy: [NO_ID], edits: [swap(PEOPLE, "available: filled(entry.id)", "available: true")] },
  { id: "m57-a-failed-permission-read-is-no-write-access", mutant: "M57", defect: "a failed permission read counts as no write access, so that the thread becomes outsider text", killedBy: FAILED_READ, edits: [swap(FACTS, ACCESS_FAILED, ACCESS_FAILED.replace("unreadable: true", "unreadable: false"))] },
  { id: "m36-a-member-counts-as-write-by-association", mutant: "M36", defect: "a member of the organization counts as a person with write access by association alone, so that a member with read access drives the loop", killedBy: [MEMBER_WRITE_TEST], edits: [swap(FACTS, OWNER_ASSOCIATION, OWNER_OR_MEMBER_ASSOCIATION)] },
  { id: "m67-an-edit-by-another-actor-keeps-the-lower-severity", mutant: "M67", defect: "a bot thread whose first comment another actor edited keeps its lower severity", killedBy: EDITED, edits: [swap(FACTS, EDIT_RULE, "  return severityOf(firstComment.body, severityMap);")] },
  { id: "m67-an-unreadable-edit-keeps-the-lower-severity", mutant: "M67", defect: "a bot thread whose edit state cannot be read keeps the severity of its first comment", killedBy: [EDITED[0]], edits: [swap(FACTS, UNREADABLE_EDIT, "  if (!readable) return severityOf(firstComment?.body, severityMap);")] },
  { id: "m163-the-request-provider-drops-union", mutant: "M163", defect: "the review request sent to the host does not carry union true, so a gap request replaces the reviewers already asked", killedBy: [UNION_REQUESTS, UNION_SCENARIO], edits: [swap(REQUESTS, 'teamSlugs: listOf(wanted, "teamSlugs"), union: true } });', 'teamSlugs: listOf(wanted, "teamSlugs") } });')] },
  { id: "m163-the-runner-drops-union", mutant: "M163", defect: "the runner sends a gap request without union true", killedBy: [UNION_RUN], edits: [swap(RUN, "{ ...wanted, union: true });", "{ ...wanted });")] },
  { id: "m163-the-plan-drops-union", mutant: "M163", defect: "the request plan no longer carries union true", killedBy: [UNION_PLAN], edits: [swap(PLAN, "union: true, skipped: [], notes: []", "skipped: [], notes: []")] },
  { id: "m264-author-reply-makes-the-thread-unavailable", mutant: "M264", defect: "a reply by the pull request author whose own permission read fails makes the reviewer's thread unavailable, so the watch says reviewer_unavailable and needs you", killedBy: [killer(SNAPSHOT_TEST, "a reply by the pull request author does not make a reviewer's thread unavailable")], edits: [swap(`${SCRIPTS}/providers/github/snapshot.mjs`, "reader.unreadable && (index === 0 || reader.person.id !== ctx.authorId)", "reader.unreadable")] },
  { id: "m60-the-doctor-passes-an-entry-with-no-id", mutant: "M60", defect: "the doctor check passes a reviewer entry that has no id", killedBy: [DOCTOR_NO_ID], edits: [swap(DOCTOR, "if (!filled(entry?.id)) return", "if (false) return")] },
  { id: "m60-the-doctor-passes-a-changed-id", mutant: "M60", defect: "the doctor check passes a reviewer whose id no longer matches the account behind its login", killedBy: [DOCTOR_CHANGED], edits: [swap(DOCTOR, "if (current.id !== entry.id) return", "if (false) return")] },
  { id: "m450-the-review-switch-is-never-read", mutant: "M450", defect: "pr request-reviews asks the reviewers although review.enabled is false", killedBy: [SWITCH_OFF], edits: [swap(REQUEST_COMMAND, "if (reviewIsOff(config.read)) return", "if (false) return")] },
  { id: "m450-no-script-reads-the-review-switch", mutant: "M450", defect: "no script reads the row review.enabled, so a row of review-people.json has no reader", killedBy: [EVERY_ROW_READ], edits: [swap(SETTINGS, 'export const reviewIsOff = (read) => read("review.enabled") === false;', "export const reviewIsOff = () => false;")] },
  { id: "m451-the-waiting-warning-waits-for-one-more", mutant: "M451", defect: "the warning for a full review queue comes only when the count is above the limit, so the sixth waiting pull request is not warned about", killedBy: [QUEUE_SIXTH], edits: [swap(QUEUE, "waiting < limit", "waiting <= limit")] },
  { id: "m452-an-off-limit-still-warns", mutant: "M452", defect: "a review queue limit of off still warns, because the shipped default takes its place", killedBy: [QUEUE_SILENT], edits: [swap(QUEUE, 'if (given === "off") return null;', "")] },
  { id: "m453-a-bounded-watch-hides-a-failed-read", mutant: "M453", defect: "a bounded watch whose every read failed ends with exit 3 and no error, so the harness asks again for ever", killedBy: [BOUNDED_ERROR], edits: [swap(LOOP, "if (last === null) return", "if (false) return")] },
  { id: "m454-the-closed-contribution-computes-the-event", mutant: "M454", defect: "the closed contribution builds the event itself, so attention is no longer the only producer of event and needs_you", killedBy: [NO_SECOND_PRODUCER], edits: [swap(CLOSED, 'state: "closed" });', 'state: "closed", event: "closed" });')] },
  { id: "m455-the-closed-state-never-reaches-attention", mutant: "M455", defect: "the watch no longer hands attention a snapshot whose queue is closed, so a closed contribution is never noticed", killedBy: [CLOSED_VIA_ATTENTION, CLOSED_NOTICED], edits: [swap(CLOSED, "{ ...snapshot, queue: CLOSED_QUEUE } : snapshot", "snapshot : snapshot")] },
  { id: "m700-the-watch-reads-no-stack", mutant: "M700", defect: "the watch asks the host for no stack, so a stacked pull request is watched as if it stood alone", killedBy: [STACK_ASKED], edits: [swap(WATCH_STACK, "changeHost.snapshot(ref, { stack: true }), lost: null", "changeHost.snapshot(ref), lost: null")] },
  { id: "m701-the-place-in-the-stack-is-printed-on-every-poll", mutant: "M701", defect: "the place in the stack is printed again on every poll, so a long watch repeats one line until it buries the events", killedBy: STACK_ONCE, edits: [swap(LOOP, "if (here !== null && here !== place) {", "if (here !== null) {")] },
  { id: "m702-an-unreadable-stack-is-asked-for-on-every-poll", mutant: "M702", defect: "a stack read that failed once is tried and reported again on every poll, so one broken field turns the watch into a stream of notices", killedBy: [STACK_DROPPED_ONCE], edits: [swap(WATCH_STACK, "withStack = false;", "withStack = true;")] },
  { id: "m703-the-queue-position-is-left-out-of-the-watch-line", mutant: "M703", defect: "the watch line and its change tuple carry no queue position, so a pull request that moves up the queue prints nothing", killedBy: QUEUE_PLACE_LINE, edits: [swap(WATCH_LINE, 'const FIELDS = Object.freeze(["event", "needs_you", "reason", "position"]);', 'const FIELDS = Object.freeze(["event", "needs_you", "reason"]);')] },
  { id: "m704-the-text-line-never-says-the-queue-position", mutant: "M704", defect: "calmer pr watch prints a queued line without the position, though the spec says queued, position N", killedBy: [QUEUE_PLACE_TEXT], edits: [swap(WATCH_COMMAND, "line.position === undefined ? \"\" : `, position ${line.position}`", "true ? \"\" : `, position ${line.position}`")] },
  { id: "m705-the-review-mode-never-reaches-the-watch-policy", mutant: "M705", defect: "pr watch and status read the review settings on their own and drop the review mode, so a mode set in the config is applied by pr round only", killedBy: SAME_SETTINGS, edits: [swap(WATCH_INPUTS, "const policy = ctx.policy ?? settings.policy;", "const policy = ctx.policy ?? { timeout_min: settings.policy.timeout_min, round_cap: settings.policy.round_cap };")] },
  { id: "m706-the-query-never-asks-for-the-replaced-commit", mutant: "M706", defect: "the snapshot query leaves out the commit that a force push replaced, so a red head that was force-pushed away is never seen", killedBy: [REPLACED_ASKED], edits: [swap(PROVIDER_SNAPSHOT, "afterCommit { oid } beforeCommit { oid ${PAST_ROLLUP} } }", "afterCommit { oid } }")] },
  { id: "m707-a-force-pushed-red-head-leaves-the-history", mutant: "M707", defect: "history keeps the red heads of the recent commits only, so a force push that replaces a red head wipes it from the round count", killedBy: [REPLACED_KEPT], edits: [swap(PROVIDER_SNAPSHOT, "node.commit), ...replaced].filter(", "node.commit)].filter(")] },
  { id: "m708-the-head-under-watch-is-listed-as-a-red-head", mutant: "M708", defect: "history lists the head under watch among the red heads, so the round count adds it twice", killedBy: [REPLACED_NOT_HEAD], edits: [swap(PROVIDER_SNAPSHOT, "commit?.oid && commit.oid !== head && red(", "commit?.oid && red(")] },
  { id: "m709-the-digest-is-taken-from-the-first-comment", mutant: "M709", defect: "the thread digest is taken from the first comment, so an answer posted after it never matches and an edit to the last comment goes unseen", killedBy: [DIGEST_OF_LAST], edits: [swap(PROVIDER_SNAPSHOT, "const last = comments.at(-1);", "const last = comments[0];")] },
  { id: "m1181-pr-watch-judges-without-the-logged-overrides", mutant: "M1181", defect: "pr watch hands attention the plain policy, so an override the user logged for a gate thread never clears it", killedBy: [OVERRIDE_WATCH], edits: [swap(WATCH_COMMAND, "policy: inputs.policyFor(ref.id),", "policy: inputs.policy,")] },
  { id: "m1182-request-reviews-computes-outcomes-without-the-logged-overrides", mutant: "M1182", defect: "pr request-reviews computes the outcomes without the logged overrides, so a gate bot whose thread the user overrode is never asked again", killedBy: [OVERRIDE_REQUEST], edits: [swap(REQUEST_COMMAND, "now: now(), overrides: policy.overrides });", "now: now() });")] },
  { id: "m1183-the-override-log-is-read-for-one-fixed-pull-request", mutant: "M1183", defect: "the override log is read for one fixed pull request, so another pull request gets the overrides of that one", killedBy: [OVERRIDE_INPUTS, OVERRIDE_OTHER_PULL], edits: [swap(WATCH_INPUTS, "home: store.home, pr });", "home: store.home, pr: \"github.com/o/r#7\" });")] },
  { id: "m1184-an-injected-policy-loses-its-overrides", mutant: "M1184", defect: "overrides that an injected policy already carries are dropped when the logged ones are added", killedBy: [OVERRIDE_INJECTED], edits: [swap(WATCH_INPUTS, "...(policy.overrides ?? []), ", "")] },
  { id: "m1185-a-runtime-with-no-atomic-store-reads-the-log", mutant: "M1185", defect: "a runtime with a home and no atomic store still reads the override log and throws instead of reading none", killedBy: [OVERRIDE_NO_STORE], edits: [swap(WATCH_INPUTS, "store.home === undefined || store.atomic === undefined ? [] : loggedOverrides(", "false ? [] : loggedOverrides(")] },
  { id: "m1283-pull-reference-keeps-the-case-of-the-owner", mutant: "M1283", defect: "a pull request reference keeps the case of its owner as it was typed, so one pull request has two ids and its records are kept twice", killedBy: [killer("tests/reviewers/pull-ref.test.mjs", "owner and repository are lower case in every form, so one pull request has one id")], edits: [swap(`${SCRIPTS}/core/reviewers/pull-ref.mjs`, "owner: owner.toLowerCase()", "owner")] },
  { id: "m1284-pull-reference-keeps-the-case-of-the-repository", mutant: "M1284", defect: "a pull request reference keeps the case of its repository as it was typed, so one pull request has two ids and its records are kept twice", killedBy: [killer("tests/reviewers/pull-ref.test.mjs", "owner and repository are lower case in every form, so one pull request has one id")], edits: [swap(`${SCRIPTS}/core/reviewers/pull-ref.mjs`, "repo: repo.toLowerCase()", "repo")] },
  { id: "m1340-a-merged-pull-request-is-never-read-as-merged", mutant: "M1340", defect: "the provider snapshot gives no queue state for a merged pull request, so pr watch never ends on a merge and asks the user to merge a pull request that is already merged", killedBy: [MERGED_SNAPSHOT, WATCH_MERGES], edits: [swap(PROVIDER_SNAPSHOT, "if (pull.merged === true) return { position: 0, state: \"merged\" };", "if (false) return { position: 0, state: \"merged\" };")] },
  { id: "m1341-a-closed-pull-request-is-never-read-as-closed", mutant: "M1341", defect: "the provider snapshot gives no queue state for a pull request that was closed without a merge, so pr watch calls it ready and asks the user to merge it", killedBy: [MERGED_SNAPSHOT, WATCH_CLOSES], edits: [swap(PROVIDER_SNAPSHOT, "if (pull.closed === true) return { position: 0, state: \"closed\" };", "if (false) return { position: 0, state: \"closed\" };")] },
  { id: "m1342-the-snapshot-query-leaves-out-the-pull-state", mutant: "M1342", defect: "the snapshot query no longer asks for merged and closed, so the real host never says that a pull request is merged or closed", killedBy: [QUERY_ASKS_STATE], edits: [swap(PROVIDER_SNAPSHOT, "      merged\n      closed\n", "")] },
  { id: "m1343-a-pull-request-that-left-the-queue-keeps-waiting", mutant: "M1343", defect: "the watch keeps the old queue entry for ever when the entry is gone, so a pull request that was dequeued is waited on until the time is up instead of ending with exit 1", killedBy: [WATCH_LEAVES], edits: [swap(QUEUE_EXIT, "gone < GONE_READS ? held : { position: 0, state: \"left\" }", "held")] },
  { id: "m1344-one-read-without-an-entry-is-a-left-queue", mutant: "M1344", defect: "a single read with no queue entry counts as a left queue, so the moment between the end of the entry and the merged state stops the watch with exit 1", killedBy: [ONE_GAP_IS_NO_LEAVE], edits: [swap(QUEUE_EXIT, "const GONE_READS = 2;", "const GONE_READS = 1;")] },
  { id: "m1345-a-pull-request-that-was-never-queued-has-left-the-queue", mutant: "M1345", defect: "a pull request that never had a queue entry counts as one that left the queue, so every watch of an open pull request ends with exit 1", killedBy: [NEVER_QUEUED], edits: [swap(QUEUE_EXIT, "if (held === null) return snapshot;", "if (false) return snapshot;")] },
  { id: "m1346-the-agent-turn-keeps-the-watch-polling", mutant: "M1346", defect: "the watch polls on while the verdict is agent, so a red that the agent must fix idles for the whole bound and ends with still waiting", killedBy: [LOOP_AGENT_TURN, AGENT_TURN_ENDS], edits: [swap(LOOP, "result.verdict === \"agent\" || ", "")] },
  { id: "m1347-a-red-of-the-agent-names-the-author-as-the-one-waited-on", mutant: "M1347", defect: "the line of a red that the agent must fix says waiting on the author, as if somebody else had to act", killedBy: [AGENT_TURN_LINE], edits: [swap(WATCH_COMMAND, "result.verdict !== \"agent\" && result.since", "result.since")] },
  { id: "m1348-a-still-waiting-line-follows-the-turn-of-the-agent", mutant: "M1348", defect: "pr watch prints still waiting after a red that the agent must fix, though nothing is being waited on", killedBy: [AGENT_TURN_LINE], edits: [swap(WATCH_COMMAND, "result.last.result.verdict !== \"agent\" && ", "")] },
  { id: "m1349-the-lease-of-another-pull-request-is-the-lease-of-this-one", mutant: "M1349", defect: "a lease whose branch carries another pull request still hands the red of the watched pull request to the agent", killedBy: [FOREIGN_LEASE], edits: [swap(PULL_LEASE, "parsePullArgument(String(pull.number), identity)?.id === ref.id", "true")] },
  { id: "m1350-a-failed-lookup-keeps-the-lease", mutant: "M1350", defect: "when the pull request of the lease cannot be looked up, the lease is kept and the red goes to the agent", killedBy: [LOOKUP_FAILS], edits: [swap(PULL_LEASE, "    } catch {\n      return null;", "    } catch {\n      return lease;")] },
  { id: "m1351-the-watch-judges-by-the-lease-of-the-folder", mutant: "M1351", defect: "pr watch hands attention the lease of the current folder whatever pull request is watched, so a red goes to the agent for a pull request that has no lease", killedBy: [FOREIGN_LEASE, LOOKUP_FAILS], edits: [swap(WATCH_COMMAND, "lease: await leaseOfPull(ctx.lease ?? null),", "lease: ctx.lease ?? null,")] },
  { id: "m1352-the-lease-lookup-is-repeated-on-every-poll", mutant: "M1352", defect: "the pull request of the lease is looked up again on every poll, so a watch makes two requests a poll and not one", killedBy: [LOOKUP_ONCE], edits: [swap(PULL_LEASE, "if (!answers.has(branch)) {", "if (true) {")] },
  { id: "m1391-the-update-type-ignores-the-head-commit-message", mutant: "M1391", defect: "the snapshot reads the update type from the pull request title alone, so a bump whose commit message names the update type but whose title shows no versions is never read as small", killedBy: [killer(SNAPSHOT_TEST, "the snapshot names the update a dependency pull request makes, from the head commit message first and the title second")], edits: [swap(`${SCRIPTS}/providers/github/snapshot.mjs`, "?.message, pull.title)", "?.oid, pull.title)")] },
  { id: "m1392-the-update-type-ignores-the-title", mutant: "M1392", defect: "the snapshot reads the update type from the head commit message alone, so a bump whose message has no update type line is never read as small", killedBy: [killer(SNAPSHOT_TEST, "the snapshot names the update a dependency pull request makes, from the head commit message first and the title second")], edits: [swap(`${SCRIPTS}/providers/github/snapshot.mjs`, "?.message, pull.title)", "?.message, undefined)")] },
  { id: "m1363-an-optional-check-spends-the-ci-cap", mutant: "M1363", defect: "history counts an older head as red when any check failed, so one flaky optional check spends the CI cap and the first required red hands the pull request over at once", killedBy: [ROUNDS_OPTIONAL], edits: [swap(PROVIDER_SNAPSHOT, 'row.required && row.result === "failure"', 'row.result === "failure"')] },
  { id: "m1364-a-red-head-with-unread-checks-leaves-the-ci-count", mutant: "M1364", defect: "history drops a red head whose checks were not read or were cut off, so a required failure that could not be ruled out is not counted", killedBy: [ROUNDS_UNREAD], edits: [swap(PROVIDER_SNAPSHOT, "if (nodes(contexts).length === 0 || contexts.pageInfo?.hasNextPage === true) return true;", "if (contexts?.pageInfo?.hasNextPage === true) return true;")] },
  { id: "m1365-an-outsider-spends-the-review-cap", mutant: "M1365", defect: "history counts the changes-requested review of a reader with no write access toward the review cap, so outsider text drives the fix loop", killedBy: [ROUNDS_OUTSIDER], edits: [swap(PROVIDER_SNAPSHOT, " && drivesFixLoop(review))", ")")] },
  { id: "m1366-the-query-reads-no-checks-of-the-recent-commits", mutant: "M1366", defect: "the snapshot query reads only the rollup state of the recent commits, so the required flag of their checks is unknown", killedBy: [ROUNDS_QUERY], edits: [swap(PROVIDER_SNAPSHOT, "recent: commits(last: 20) { nodes { commit { oid ${PAST_ROLLUP} } } }", "recent: commits(last: 20) { nodes { commit { oid statusCheckRollup { state } } } }")] },
  { id: "m1245-the-snapshot-query-leaves-out-the-check-suites-of-the-head", mutant: "M1245", defect: "the snapshot query does not ask for the check suites of the head, so a pushed head never gets a recorded push time and the scoped wait is never met", killedBy: [PUSH_QUERY_FIELDS], edits: [swap(PROVIDER_SNAPSHOT, "oid checkSuites(last: 100) { nodes { createdAt push { nextSha } } } statusCheckRollup", "oid statusCheckRollup")] },
  { id: "m1246-the-recorded-push-time-is-the-commit-date", mutant: "M1246", defect: "the recorded push time is taken from the commit date, which whoever commits sets, so a head dated months back passes the scoped wait on the day it is pushed", killedBy: [PUSH_RECORDED], edits: [swap(PROVIDER_SNAPSHOT, "pushRecordedAt: recordedPush({ headSha: pull.headRefOid, forcePushes: timeline.forcePushes, suites: nodes(headCommit?.checkSuites).map((suite) => ({ nextSha: suite.push?.nextSha, at: suite.createdAt })) }),", "pushRecordedAt: headCommit?.committedDate ?? null,")] },
  { id: "m1567-a-bot-keeps-the-login-github-sends", mutant: "M1567", defect: "the snapshot copies the login of a bot as GitHub sends it, without [bot], so the scoped allowlist, the reviewer config and the request read-back never match it", killedBy: [BOUNDARY_NAMES], edits: [swap(PROVIDER_SNAPSHOT, 'login: kind === "bot" ? botNamed(actor.login) : actor.login,', "login: actor.login,")] },
  { id: "m1568-a-team-in-the-timeline-keeps-the-bare-slug", mutant: "M1568", defect: "the asked list of the snapshot names a team by its bare slug, so a team request is never found again under org/slug", killedBy: [BOUNDARY_NAMES], edits: [swap(PROVIDER_SNAPSHOT, 'if (reviewer.__typename === "Team") return teamNamed(reviewer.organization?.login, reviewer.slug);', 'if (reviewer.__typename === "Team") return reviewer.slug;')] },
  { id: "m1569-a-pending-team-keeps-the-bare-slug", mutant: "M1569", defect: "the pending team requests of the snapshot carry the bare slug, so read-back reports a requested team as request-ignored", killedBy: [BOUNDARY_NAMES, TEAM_REQUEST_FAKE], edits: [swap(PROVIDER_SNAPSHOT, "slug: teamNamed(team.organization?.login, team.slug) })),", "slug: team.slug })),")] },
  { id: "m1570-a-bot-in-the-timeline-keeps-the-bare-login", mutant: "M1570", defect: "the asked list of the snapshot names a requested bot by the login GitHub sends, so a re-request of a bot is not recognised as sent", killedBy: [BOUNDARY_NAMES], edits: [swap(PROVIDER_SNAPSHOT, '=== "bot" ? botNamed(reviewer.login) : reviewer.login;', '=== "bot" ? reviewer.login : reviewer.login;')] },
  { id: "m1571-the-query-does-not-ask-the-organisation-of-a-team", mutant: "M1571", defect: "the snapshot query does not ask for the organisation of a requested team, so a team can only be named by its bare slug", killedBy: [QUERY_ASKS_ORGANISATION], edits: [swap(PROVIDER_SNAPSHOT, "... on Team { slug organization { login } }", "... on Team { slug }")] },
  { id: "m1572-the-read-back-compares-every-name-as-a-person", mutant: "M1572", defect: "request read-back compares each wanted name as a person, so a requested bot is reported as ignored", killedBy: [BOT_REQUEST_FAKE, BOT_IS_NOT_PERSON], edits: [swap(RUN, "identityOf(KIND_OF[group], name)", 'identityOf("human", name)')] },
  { id: "m1573-an-identity-keeps-the-bot-suffix", mutant: "M1573", defect: "an identity keeps the [bot] suffix of a bot, so the name GitHub sends and the name in the config are two identities", killedBy: [IDENTITY_NAMES], edits: [swap(IDENTITY, 'kind === "bot" && endsWithSuffix(lower) ? lower.slice(0, -BOT_SUFFIX.length) : lower', "lower")] },
  { id: "m1574-a-qualified-team-is-qualified-again", mutant: "M1574", defect: "a team slug that already holds the organisation is prefixed with it again, so the name is org/org/slug", killedBy: [IDENTITY_TEAM], edits: [swap(IDENTITY, 'slug.includes("/") || ', "")] },
  { id: "m2079-a-pending-team-is-not-a-requested-row", mutant: "M2079", defect: "the snapshot keeps a pending team out of requested, so outcomes, the re-request plan and the apply read-back never see a team that was asked", killedBy: [TEAM_WAITS, TEAM_NOT_ASKED_AGAIN, TEAM_READ_BACK, TEAM_ROW], edits: [swap(PROVIDER_SNAPSHOT, "requested: reviewers.map((reviewer) =>", 'requested: reviewers.filter((reviewer) => reviewer.__typename !== "Team").map((reviewer) =>')] },
  { id: "m2080-a-pending-team-counts-twice", mutant: "M2080", defect: "a team that is both a requested row and a requested team counts twice toward the 15 pending requests", killedBy: [TEAM_COUNTS_ONCE], edits: [swap(PLAN, "snapshot.requested.filter((row) => !teams.some((team) => team.id === row.who.id)).length + teams.length", "snapshot.requested.length + teams.length")] },
  { id: "m2081-a-team-row-keeps-the-bare-slug", mutant: "M2081", defect: "the requested row of a team keeps the bare slug, so a re-request step named org/slug is never found on GitHub", killedBy: [TEAM_READ_BACK, TEAM_ROW], edits: [swap(PROVIDER_SNAPSHOT, "login: teamNamed(team.organization?.login, team.slug), kind", "login: team.slug, kind")] },
  { id: "m2082-the-first-seen-clock-is-never-read-back", mutant: "M2082", defect: "the first-seen time that an earlier process stored is ignored, so a bounded call starts the 15-minute windows again", killedBy: [SEEN_KEPT], edits: [swap(FIRST_SEEN, 'if (stored.status === "ok" && isTime(stored.value?.at)) {', 'if (false) {')] },
  { id: "m2083-a-new-head-keeps-the-old-clock", mutant: "M2083", defect: "the clock file is keyed by pull request alone, so a new head inherits the time of the old head", killedBy: [SEEN_NEW_HEAD], edits: [swap(FIRST_SEEN, "const name = `${prefix}${digestOf(read.headSha)}.json`;", "const name = `${prefix}x.json`;")] },
  { id: "m2084-an-old-head-file-is-never-removed", mutant: "M2084", defect: "the file of a replaced head stays on disk and the folder grows with every push", killedBy: [SEEN_NEW_HEAD], edits: [swap(FIRST_SEEN, "for (const old of namesWith(home, prefix)) atomic.removeKind(KIND, join(folderOf(home), old));", "")] },
  { id: "m2085-the-clock-only-moves-later", mutant: "M2085", defect: "an earlier push time that GitHub reports is ignored in favour of a later stored time", killedBy: [SEEN_EARLIER], edits: [swap(FIRST_SEEN, "Date.parse(left) <= Date.parse(right)", "Date.parse(left) >= Date.parse(right)")] },
  { id: "m2086-the-clock-ignores-the-pull-request", mutant: "M2086", defect: "the clock file is keyed by head alone, so two pull requests share one clock", killedBy: [SEEN_TWO_PULLS], edits: [swap(FIRST_SEEN, "const prefix = `${digestOf(read.id)}-`;", "const prefix = `${digestOf(read.headSha)}-`;")] },
  { id: "m2087-pr-watch-reads-the-clock-from-the-host-it-was-given", mutant: "M2087", defect: "pr watch hands the change host to the loop without the first-seen wrapper", killedBy: [SEEN_WIRED], edits: [swap(PR_WATCH, "changeHost: withFirstSeen({ ctx, changeHost: ctx.changeHost })", "changeHost: ctx.changeHost")] },
  { id: "m2088-a-people-only-wait-is-not-detected", mutant: "M2088", defect: "the watch never recognises that only people remain, so it polls until the bound runs out and never releases the lease", killedBy: [PEOPLE_STOPS, PEOPLE_JSON], edits: [swap(WATCH_LOOP, "if (waitsOnPeople(result)) return", "if (false) return")] },
  { id: "m2089-a-team-is-not-a-person", mutant: "M2089", defect: "a team that was asked does not count as people, so the watch keeps polling", killedBy: [PEOPLE_TEAM], edits: [swap(PEOPLE_WAIT, '["human", "team"]', '["human"]')] },
  { id: "m2090-a-bot-counts-as-people", mutant: "M2090", defect: "a bot inside its window counts as people, so the watch stops while a machine still owes an answer", killedBy: [PEOPLE_BOT], edits: [swap(PEOPLE_WAIT, '["human", "team"]', '["human", "team", "bot"]')] },
  { id: "m2091-one-person-is-enough", mutant: "M2091", defect: "the watch stops when any pending outcome is a person, even when a machine is pending too", killedBy: [PEOPLE_BOT], edits: [swap(PEOPLE_WAIT, "pending.every((outcome) => PEOPLE.includes(outcome.kind))", "pending.some((outcome) => PEOPLE.includes(outcome.kind))")] },
  { id: "m2092-a-queued-pull-is-not-waited-on", mutant: "M2092", defect: "the people check ignores the reason, so a queued pull request with a person asked stops the watch", killedBy: [PEOPLE_QUEUE], edits: [swap(PEOPLE_WAIT, 'result.reason !== "review_pending"', 'false')] },
  { id: "m2093-the-lease-is-never-released", mutant: "M2093", defect: "the watch stops on people without releasing the lease it holds", killedBy: [PEOPLE_STOPS, PEOPLE_JSON], edits: [swap(PR_WATCH, "held === null ? { exit: EXIT.ok, lines: [] } :", "true ? { exit: EXIT.ok, lines: [] } :")] },
  { id: "m2094-a-lease-of-another-pull-is-released", mutant: "M2094", defect: "the lease is released without asking whether it carries this pull request", killedBy: [PEOPLE_OTHER_PULL], edits: [swap(PR_WATCH, "const held = await leaseOfPull(ctx.lease ?? null);", "const held = ctx.lease ?? null;")] },
  { id: "m2095-no-lease-fails-the-stop", mutant: "M2095", defect: "a watch with no lease crashes or stays silent instead of printing the line", killedBy: [PEOPLE_NO_LEASE], edits: [swap(PR_WATCH, "held === null ? { exit: EXIT.ok, lines: [] } :", "held === null ? { exit: EXIT.error, lines: [] } :")] },
  { id: "m2096-a-failed-release-is-hidden", mutant: "M2096", defect: "a release that failed is not shown and the exit code stays 0", killedBy: [PEOPLE_FAILED], edits: [swap(PR_WATCH, "if (released.exit !== EXIT.ok) for (const text of released.lines) await printText(text);", "")] },
  { id: "m2097-the-words-are-printed-in-json-mode", mutant: "M2097", defect: "the waiting words are mixed into the json event stream", killedBy: [PEOPLE_JSON], edits: [swap(PR_WATCH, "if (!json) await print(peopleWaitWords(", "if (true) await print(peopleWaitWords(")] },
  { id: "m2098-the-words-name-no-time", mutant: "M2098", defect: "the waiting words lose the time since which the person was asked", killedBy: [PEOPLE_STOPS], edits: [swap(PEOPLE_WAIT, "time: clockOf(since ?? result.since)", 'time: "an unknown time"')] },
  { id: "m2099-the-people-wait-line-is-reworded", mutant: "M2099", defect: "the line of the people-only wait is reworded and no longer equals the approved copy", killedBy: [PEOPLE_COPY], edits: [swap(PEOPLE_TEXT, "nothing for you yet.", "nothing needed from you.")] },
  { id: "m2531-a-wrapped-host-is-wrapped-again", mutant: "M2531", defect: "the head clock wrapper does not recognise its own host, so every consumer stacks a clock on a clock", killedBy: [WRAP_ONCE], edits: [swap(FIRST_SEEN, "changeHost === undefined || WRAPPED.has(changeHost)) return changeHost;", "changeHost === undefined) return changeHost;")] },
  { id: "m2532-a-null-host-is-wrapped", mutant: "M2532", defect: "the head clock wrapper builds a host out of a null change host", killedBy: [NULL_HOST], edits: [swap(FIRST_SEEN, "if (changeHost === null || changeHost === undefined || WRAPPED.has(changeHost)) return changeHost;", "if (WRAPPED.has(changeHost)) return changeHost;")] },
  { id: "m2533-a-wrapped-host-is-not-remembered", mutant: "M2533", defect: "the head clock wrapper never marks what it built, so a second wrap stacks another clock", killedBy: [WRAP_ONCE], edits: [swap(FIRST_SEEN, "WRAPPED.add(wrapped);", "")] },
  { id: "m2534-the-global-json-flag-is-ignored", mutant: "M2534", defect: "pr watch ignores the global --json flag, so text lines are mixed into the JSON on stdout", killedBy: [JSON_ONLY], edits: [swap(PR_WATCH, "ctx.flags?.json === true || parsed.options.json === true", "parsed.options.json === true")] },
  { id: "m2535-events-mode-prints-text", mutant: "M2535", defect: "pr watch with --events does not switch to json mode, so text lines reach stdout between the events", killedBy: [EVENTS_ONLY], edits: [swap(PR_WATCH, "|| parsed.options.events === true;", ";")] },
  { id: "m2536-an-unasked-person-counts-as-asked", mutant: "M2536", defect: "the people-only exit never asks whether the pending person was requested, so a person who only commented ends the watch", killedBy: [UNASKED_IS_AGENT], edits: [swap(PEOPLE_WAIT, ".some(unasked);", ".some(() => false);")] },
  { id: "m2537-the-loop-skips-the-asked-check", mutant: "M2537", defect: "the watch loop stops on people without asking whether every pending person was requested", killedBy: [UNASKED_IS_AGENT], edits: [swap(WATCH_LOOP, "askedEveryone(result, { snapshot, reviewers }) ?", "true ?")] },
  { id: "m2538-an-asked-person-is-unasked", mutant: "M2538", defect: "the asked check is inverted, so a person who was requested no longer ends the watch", killedBy: [ASKED_IS_PEOPLE], edits: [swap(PEOPLE_WAIT, "&& !asked(reviewers[outcome.reviewer])", "&& asked(reviewers[outcome.reviewer])")] },
  { id: "m2539-a-timed-out-run-is-not-infra", mutant: "M2539", defect: "the snapshot reads no conclusion as an infrastructure failure, so the cap never grants the free rerun", killedBy: [INFRA_CLASSES], edits: [swap(PROVIDER_SNAPSHOT, 'Object.freeze(["timed_out", "cancelled"])', "Object.freeze([])")] },
  { id: "m2540-every-failure-is-infra", mutant: "M2540", defect: "the snapshot marks every failed run as an infrastructure failure, so a real red run gets a free rerun", killedBy: [FAILURES_STAY_PLAIN], edits: [swap(PROVIDER_SNAPSHOT, '? "infra" : "test";', '? "infra" : "infra";')] },
  { id: "m2541-json-mode-prints-release-text-to-stdout", mutant: "M2541", defect: "pr watch writes the text of a failed lease release to stdout in json mode, so a machine reader gets text between the events", killedBy: [JSON_RELEASE], edits: [swap(PR_WATCH, "const printText = async (text) => (json ? ctx.output?.errorLine?.(text) : print(text));", "const printText = async (text) => print(text);")] },
  { id: "m2633-a-closed-contribution-is-compared-with-the-upstream-as-written", mutant: "M2633", defect: "the repository of the pull request and of the session are compared with the upstream as written, so a contribution on another spelling of the host or under the former name of the upstream is not a contribution and its work key is never released", killedBy: [UPSTREAM_SPELLINGS], edits: [swap(CLOSED, CLOSED_CHECK, 'if (ref?.repo !== "calmer" || ctx.identity?.repo !== "calmer") return null;')] },
  { id: "m2634-a-pull-request-on-another-host-is-a-closed-contribution", mutant: "M2634", defect: "the host of the repository is not compared, so a pull request on a host that only starts like github.com, with the owner and the name of the upstream, is read as a contribution and releases a work key", killedBy: [LOOKALIKES], edits: [swap(CLOSED, CLOSED_CHECK, 'if (!isUpstream({ ...ref, host: "github.com" }) || !isUpstream({ ...ctx.identity, host: "github.com" })) return null;')] },
  { id: "m2710-the-line-names-one-party", mutant: "M2710", defect: "the people-only line names only the first waiting party, so a second person or a team that holds the pull request is not named", killedBy: [ALL_PARTIES], edits: [swap(PEOPLE_WAIT, 'who: [...new Set(waiters.map((waiter) => waiter.name))].join(", ")', "who: waiters[0].name")] },
  { id: "m2711-the-line-uses-the-first-time", mutant: "M2711", defect: "the people-only line shows the request time of the first party and not the oldest one, so the wait looks shorter than it is", killedBy: [ALL_PARTIES], edits: [swap(PEOPLE_WAIT, 'const since = oldestOf(waiters.map((waiter) => waiter.at).filter((at) => typeof at === "string"));', "const since = waiters[0].at;")] },
  { id: "m2712-the-watch-prints-the-line-without-the-parties", mutant: "M2712", defect: "pr watch builds the line from the verdict alone, so it names one party whatever the snapshot holds", killedBy: [ALL_PARTIES_WATCH], edits: [swap(PR_WATCH, "result: result.last.result, snapshot: result.last.snapshot, reviewers: inputs.reviewers })", "result: result.last.result })")] },
  { id: "m2713-a-null-record-stops-the-watch", mutant: "M2713", defect: "the clock reads the time of a record without asking whether the record holds a value, so a record that holds null stops every later run", killedBy: [NULL_RECORD], edits: [swap(FIRST_SEEN, "isTime(stored.value?.at)", "isTime(stored.value.at)")] },
  { id: "m2714-a-failed-write-stops-the-watch", mutant: "M2714", defect: "an error of the clock folder is thrown to the watch, so a read-only folder or a folder at the path of a record ends every poll", killedBy: [FOLDER_AT_RECORD], edits: [swap(FIRST_SEEN, "return await remember(kept, read);\n    } catch {\n      return read;\n    }", "return await remember(kept, read);\n    } catch (error) {\n      throw error;\n    }")] },
  { id: "m2715-the-clock-folder-is-never-swept", mutant: "M2715", defect: "no record of the clock is ever removed after its head is gone, so the folder grows by one file for every pull request that is watched", killedBy: [OLD_RECORDS], edits: [swap(FIRST_SEEN, "  sweep({ atomic, home, now });\n  return read;", "  return read;")] },
  { id: "m2716-a-young-record-is-swept", mutant: "M2716", defect: "the sweep removes a record at any age, so the clock of a head that is still watched starts again at every other first sighting", killedBy: [OLD_RECORDS], edits: [swap(FIRST_SEEN, "stat.isFile() && now - stat.mtimeMs > KEEP_MS", "stat.isFile()")] },
  { id: "m2717-a-read-sweeps-the-folder", mutant: "M2717", defect: "the sweep also runs when a record is read, so the record of the head that is being watched is removed once it is 30 days old", killedBy: [READ_KEEPS_RECORD], edits: [swap(FIRST_SEEN, "if (first !== stored.value.at) await atomic.writeKind(KIND, path, { v: ON_DISK_VERSION, at: first });", "if (first !== stored.value.at) await atomic.writeKind(KIND, path, { v: ON_DISK_VERSION, at: first });\n    sweep({ atomic, home, now });")] },
  { id: "m2980-a-person-who-reviewed-the-head-is-unasked", mutant: "M2980", defect: "the asked check reads only the open requests, so a person whose request GitHub dropped with a comment-only review of the head counts as unasked and the watch returns exit 3 at once on every call", killedBy: [killer("tests/reviewers/people-wait-commented.test.mjs", "R6-OU-7: a person whose only review of the head is a comment is asked already, so the watch ends as a wait on that person")], edits: [swap(PEOPLE_WAIT, " || reviews.some((review) => review.sha === snapshot.headSha && personMatches(reviewer, review.author))", "")] },
  { id: "m2981-a-review-of-an-older-head-counts-as-asked", mutant: "M2981", defect: "the asked check takes a review of any head, so a comment on an older head ends the watch as a wait on a person who was never asked about the new head", killedBy: [killer("tests/reviewers/people-wait-commented.test.mjs", "R6-OU-7: a comment on an older head leaves the person unasked on the new head: exit 3, the lease is kept")], edits: [swap(PEOPLE_WAIT, "review.sha === snapshot.headSha && personMatches(reviewer, review.author)", "personMatches(reviewer, review.author)")] },
  { id: "m2982-the-snapshot-reads-no-summary-of-a-failed-run", mutant: "M2982", defect: "the snapshot classes a failed run by its conclusion alone, so a run that lost its runner is a test failure and spends the CI round cap", killedBy: [killer("tests/reviewers/snapshot-lost-runner.test.mjs", "R6-OU-4: a failed check whose summary says the runner was lost has the class infra in the snapshot and does not spend the CI cap")], edits: [swap(PROVIDER_SNAPSHOT, 'return LOST_RUNNER.some((phrase) => text.includes(phrase)) ? "infra" : "test";', 'return "test";')] },
  { id: "m2983-the-snapshot-does-not-ask-for-the-summary", mutant: "M2983", defect: "the snapshot query leaves out the summary of a check run, so GitHub sends none and a lost runner is never read", killedBy: [killer("tests/reviewers/snapshot-lost-runner.test.mjs", "R6-OU-4: the snapshot asks GitHub for the summary of a check run")], edits: [swap(PROVIDER_SNAPSHOT, "name status conclusion summary isRequired(pullRequestNumber: $number) checkSuite", "name status conclusion isRequired(pullRequestNumber: $number) checkSuite")] },
];
