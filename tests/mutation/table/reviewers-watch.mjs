const SCRIPTS = "plugins/calmer/skills/calmer/scripts";
const PEOPLE = `${SCRIPTS}/core/reviewers/people.mjs`;
const FACTS = `${SCRIPTS}/core/reviewers/facts.mjs`;
const PLAN = `${SCRIPTS}/core/reviewers/plan.mjs`;
const RUN = `${SCRIPTS}/core/reviewers/run.mjs`;
const REQUESTS = `${SCRIPTS}/providers/github/review-requests.mjs`;

const PEOPLE_TEST = "tests/reviewers/people.test.mjs";
const FACTS_TEST = "tests/reviewers/facts.test.mjs";
const SNAPSHOT_TEST = "tests/reviewers/snapshot.test.mjs";
const PLAN_TEST = "tests/reviewers/plan.test.mjs";
const RUN_TEST = "tests/reviewers/run.test.mjs";
const REQUESTS_TEST = "tests/reviewers/review-requests.test.mjs";
const SCENARIOS_TEST = "tests/reviewers/fake-gh-scenarios.test.mjs";

const swap = (file, find, replace) => ({ file, find, replace });
const killer = (file, test) => ({ file, test });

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
const UNION_RUN = killer(RUN_TEST, "every gap request carries union true, so dropping union fails here");
const UNION_REQUESTS = killer(REQUESTS_TEST, "forces union true even when the caller omits it");
const UNION_SCENARIO = killer(SCENARIOS_TEST, "a code owner that arrives 1 s after ready stays requested");

const ACCESS_FAILED = "  if (permission === undefined || permission === null) return { writeAccess: false, unreadable: true };";
const EDIT_RULE = "  return editedByAnother ? TOP : severityOf(firstComment.body, severityMap);";
const UNREADABLE_EDIT = "  if (!readable) return TOP;";

export const rows = [
  { id: "m60-an-entry-with-no-id-counts-as-available", mutant: "M60", defect: "a reviewer entry with no id counts as available", killedBy: [NO_ID], edits: [swap(PEOPLE, "available: filled(entry.id)", "available: true")] },
  { id: "m57-a-failed-permission-read-is-no-write-access", mutant: "M57", defect: "a failed permission read counts as no write access, so that the thread becomes outsider text", killedBy: FAILED_READ, edits: [swap(FACTS, ACCESS_FAILED, ACCESS_FAILED.replace("unreadable: true", "unreadable: false"))] },
  { id: "m67-an-edit-by-another-actor-keeps-the-lower-severity", mutant: "M67", defect: "a bot thread whose first comment another actor edited keeps its lower severity", killedBy: EDITED, edits: [swap(FACTS, EDIT_RULE, "  return severityOf(firstComment.body, severityMap);")] },
  { id: "m67-an-unreadable-edit-keeps-the-lower-severity", mutant: "M67", defect: "a bot thread whose edit state cannot be read keeps the severity of its first comment", killedBy: [EDITED[0]], edits: [swap(FACTS, UNREADABLE_EDIT, "  if (!readable) return severityOf(firstComment?.body, severityMap);")] },
  { id: "m163-the-request-provider-drops-union", mutant: "M163", defect: "the review request sent to the host does not carry union true, so a gap request replaces the reviewers already asked", killedBy: [UNION_REQUESTS, UNION_SCENARIO], edits: [swap(REQUESTS, 'teamSlugs: listOf(wanted, "teamSlugs"), union: true } });', 'teamSlugs: listOf(wanted, "teamSlugs") } });')] },
  { id: "m163-the-runner-drops-union", mutant: "M163", defect: "the runner sends a gap request without union true", killedBy: [UNION_RUN], edits: [swap(RUN, "{ ...wanted, union: true });", "{ ...wanted });")] },
  { id: "m163-the-plan-drops-union", mutant: "M163", defect: "the request plan no longer carries union true", killedBy: [UNION_PLAN], edits: [swap(PLAN, "union: true, skipped: [], notes: []", "skipped: [], notes: []")] },
  { id: "m264-author-reply-makes-the-thread-unavailable", mutant: "M264", defect: "a reply by the pull request author whose own permission read fails makes the reviewer's thread unavailable, so the watch says reviewer_unavailable and needs you", killedBy: [killer(SNAPSHOT_TEST, "a reply by the pull request author does not make a reviewer's thread unavailable")], edits: [swap(`${SCRIPTS}/providers/github/snapshot.mjs`, "reader.unreadable && (index === 0 || reader.person.id !== ctx.authorId)", "reader.unreadable")] },
  { id: "m60-the-doctor-passes-an-entry-with-no-id", mutant: "M60", defect: "the doctor check passes a reviewer entry that has no id", killedBy: [DOCTOR_NO_ID], edits: [swap(DOCTOR, "if (!filled(entry?.id)) return", "if (false) return")] },
  { id: "m60-the-doctor-passes-a-changed-id", mutant: "M60", defect: "the doctor check passes a reviewer whose id no longer matches the account behind its login", killedBy: [DOCTOR_CHANGED], edits: [swap(DOCTOR, "if (current.id !== entry.id) return", "if (false) return")] },
];
