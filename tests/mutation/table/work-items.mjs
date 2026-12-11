const SCRIPTS = "plugins/calmer/skills/calmer/scripts";
const TREE = `${SCRIPTS}/providers/github/validate.mjs`;
const COMMAND = `${SCRIPTS}/commands/validate.mjs`;
const UNTRUSTED = `${SCRIPTS}/core/acceptance/untrusted.mjs`;

const swap = (file, find, replace) => ({ file, find, replace });
const validate = (part) => ({ file: "tests/work-items/validate.test.mjs", test: part });
const command = (part) => ({ file: "tests/work-items/commands.test.mjs", test: part });

const verify = (part) => ({ file: "tests/work-items/untrusted.test.mjs", test: part });

const BY_INITIATIVE = validate("a profile without an Initiative level caps depth at depthCapWithoutInitiative and one with it at depthCap");
const CAP_FIELDS = validate("the depth caps come from the profile fields");
const SIZE_FIELDS = validate("the child sizes come from the profile and not from a built-in number");
const CRLF_LINES = verify("a body written in the web UI with CRLF line ends yields the same VERIFY lines as one with LF");
const LINE_AGREES = verify("isVerifyLine agrees with verifyLines on every kind of line");

const COMMAND_CAPS = command("validate tree reads the depth cap of the active profile: three levels without Initiative, four with it");
const NO_SIZES = command("validate tree reads a profile that has no tree sizes as not using the tracker");
const PLAN_COMMAND = `${SCRIPTS}/commands/plan.mjs`;
const LEDGER_IN_LAYER = command("a sync writes the ledger in the plan-ledger folder of the repository layer, the only thing it adds to the home");

const PLAN_SYNC = `${SCRIPTS}/providers/github/plan-sync.mjs`;
const WORK_ITEMS = `${SCRIPTS}/providers/github/work-items.mjs`;
const planTest = (part) => ({ file: "tests/work-items/plan-sync.test.mjs", test: part });
const itemsTest = (part) => ({ file: "tests/work-items/work-items.test.mjs", test: part });

const PLAN_LAG_RESOLVE = planTest("R2-RQ-2: an unknown outcome is resolved by a consistent listing, so a lagging search index does not hide the issue");
const PLAN_LAG_RERUN = planTest("R2-RQ-2: a rerun after an unknown outcome adopts the stored issue and does not create a second one while the search index lags");
const PLAN_PENDING_LISTED = planTest("R2-RQ-2: a key with a pending record is listed before it is created, and a listing that finds nothing lets the create go on");
const PLAN_PENDING_DAMAGED = planTest("R2-RQ-2: a pending record without a start time is a damaged ledger");
const CREATOR_LISTING = itemsTest("R2-RQ-2: the creator listing reads REST, keeps to the creator, skips pull requests and follows every page");
const CREATOR_LISTING_LIMIT = itemsTest("R2-RQ-2: a creator listing that does not end within its page limit fails and does not guess");

export const rows = [
  { id: "m610-depth-cap-ignores-initiative", mutant: "M610", defect: "every profile takes the depth cap of a profile with Initiative, so a tree of four levels passes under scrum, solo and oss-tracking", killedBy: [BY_INITIATIVE, COMMAND_CAPS], edits: [swap(TREE, "profile.levels.includes(INITIATIVE) ? profile.sizes.depthCap : profile.sizes.depthCapWithoutInitiative", "profile.sizes.depthCap")] },
  { id: "m610-depth-cap-built-in", mutant: "M610", defect: "the depth cap is a built-in number and not the profile field", killedBy: [CAP_FIELDS], edits: [swap(TREE, "depthCap: profile.levels.includes(INITIATIVE) ? profile.sizes.depthCap : profile.sizes.depthCapWithoutInitiative", "depthCap: profile.levels.includes(INITIATIVE) ? 4 : 3")] },
  { id: "m611-fail-size-built-in", mutant: "M611", defect: "the fail size of children is a built-in 90 and not the profile field", killedBy: [SIZE_FIELDS], edits: [swap(TREE, "kids.length >= sizes.fail", "kids.length >= 90")] },
  { id: "m611-warn-size-built-in", mutant: "M611", defect: "the warn size of children is a built-in 25 and not the profile field", killedBy: [SIZE_FIELDS], edits: [swap(TREE, "kids.length > sizes.warn", "kids.length > 25")] },
  { id: "m612-command-reads-another-profile", mutant: "M612", defect: "validate tree reads the flow profile whatever the active profile is", killedBy: [COMMAND_CAPS], edits: [swap(COMMAND, "profiles.get(ctx.profile)", 'profiles.get("flow")')] },
  { id: "m612-no-sizes-is-checked", mutant: "M612", defect: "a profile without tree sizes is handed to the tree check", killedBy: [NO_SIZES], edits: [swap(COMMAND, "profile === undefined || profile.sizes === null ? undefined : profile", "profile")] },
  { id: "m852-verify-line-stops-at-a-line-break-character", mutant: "M852", defect: "the VERIFY line pattern reads the rest of the line with a dot, so a VERIFY line that holds a carriage return or a line separator is not seen as a VERIFY line", killedBy: [LINE_AGREES], edits: [swap(UNTRUSTED, "VERIFY:\\s*([\\s\\S]*)$/;", "VERIFY:\\s*(.*)$/;")] },
  { id: "m852-verify-line-needs-the-bullet", mutant: "M852", defect: "the VERIFY line pattern drops the optional bullet, so a bulleted VERIFY line is not seen as one", killedBy: [LINE_AGREES, CRLF_LINES], edits: [swap(UNTRUSTED, "^\\s*(?:[-*]\\s+)?(?:", "^\\s*(?:")] },
  { id: "m1250-unknown-outcome-reads-the-search-index", mutant: "M1250", defect: "an unknown-outcome create is resolved from the search index, which lags, so the stored issue is not found and a rerun can create a second one", killedBy: [PLAN_LAG_RESOLVE], edits: [swap(PLAN_SYNC, "findMarked({ planId: manifest.planId, since: started, creator: pre.viewer })", "findMarked({ planId: manifest.planId })")] },
  { id: "m1251-pending-keys-are-not-listed", mutant: "M1251", defect: "a rerun does not list the issues of the user for the keys with a pending record, so it creates a key whose issue GitHub already stored", killedBy: [PLAN_LAG_RERUN, PLAN_PENDING_LISTED], edits: [swap(PLAN_SYNC, "owed.length === 0 ? [] :", "true ? [] :")] },
  { id: "m1252-pending-time-is-not-checked", mutant: "M1252", defect: "a pending record without a valid time is accepted, so the listing starts from nothing", killedBy: [PLAN_PENDING_DAMAGED], edits: [swap(PLAN_SYNC, " || waiting.some((entry) => typeof entry?.since !== \"string\" || Number.isNaN(Date.parse(entry.since)))", "")] },
  { id: "m1253-creator-listing-reads-the-search-index", mutant: "M1253", defect: "the listing by creator falls back to the search index, which lags", killedBy: [CREATOR_LISTING], edits: [swap(WORK_ITEMS, "options.creator === undefined ? searchMarked", "true ? searchMarked")] },
  { id: "m1254-creator-listing-ignores-clock-skew", mutant: "M1254", defect: "the listing by creator starts at the exact client time, so an issue stamped a little earlier by GitHub is not listed", killedBy: [CREATOR_LISTING], edits: [swap(WORK_ITEMS, "Date.parse(since) - CLOCK_SKEW_MS", "Date.parse(since)")] },
  { id: "m1255-creator-listing-stops-at-the-first-page", mutant: "M1255", defect: "the listing by creator returns after the first page, so a marker on a later page is not seen", killedBy: [CREATOR_LISTING], edits: [swap(WORK_ITEMS, "if (rows.length < 100) return hits;", "return hits;")] },
  { id: "m1256-creator-listing-counts-pull-requests", mutant: "M1256", defect: "the listing by creator reads pull requests as issues", killedBy: [CREATOR_LISTING], edits: [swap(WORK_ITEMS, "if (row.pull_request === undefined) hits.push", "if (true) hits.push")] },
  { id: "m1257-creator-listing-guesses-past-its-limit", mutant: "M1257", defect: "the listing by creator returns what it has when it reaches its page limit instead of failing", killedBy: [CREATOR_LISTING_LIMIT], edits: [swap(WORK_ITEMS, "  throw new Error(`calmer: more than ${CREATED_PAGES * 100} issues", "  return hits;\n  throw new Error(`calmer: more than ${CREATED_PAGES * 100} issues")] },
  { id: "m1410-ledger-outside-the-repository-layer", mutant: "M1410", defect: "the plan ledger is written in a plan-ledger folder at the top of the Calmer home, which the layout does not list", killedBy: [LEDGER_IN_LAYER], edits: [swap(PLAN_COMMAND, 'join(repoLayerDir(home, identity), "plan-ledger", `${planId}.json`)', 'join(home, "plan-ledger", identity.host, identity.owner, identity.repo, `${planId}.json`)')] },
  { id: "m1285-plan-sync-refuses-a-manifest-in-another-case", mutant: "M1285", defect: "plan sync compares the repository of the manifest with the identity as typed, so a manifest that spells the owner or the repository in other capitals is refused for the repository it was made for", killedBy: [command("a manifest names its repository in any case")], edits: [swap(PLAN_COMMAND, "!== manifest.repo.toLowerCase()", "!== manifest.repo")] },
];
