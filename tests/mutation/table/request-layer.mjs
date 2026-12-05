const REQUEST = "plugins/calmer/skills/calmer/scripts/core/request";
const STORE = `${REQUEST}/store.mjs`;

const swap = (file, find, replace) => ({ file, find, replace });
const killer = (file, test) => ({ file, test });

const ASIDE = "tests/request/store-aside.test.mjs";
const CANDIDATES = killer(ASIDE, "damagedStores names the damaged, the unreadable and the foreign-format stores and never a healthy, a new, a held or a missing one");
const WITH_JOURNAL = killer(ASIDE, "moveStoreAside moves the store and its journal to the aside names, keeps every byte and leaves a path where the next write works");
const NO_OVERWRITE = killer(ASIDE, "moveStoreAside never overwrites an earlier aside file and leaves the store and its journal where they are");

const REPAIRABLE = 'const REPAIRABLE = new Set(["damaged", "unreadable", "format"]);';
const CANDIDATE_PUSH = "if (REPAIRABLE.has(state)) found.push({ ...store, state, detail });";
const JOURNAL_FIRST = "const files = [`${path}${JOURNAL_SUFFIX}`, path].filter((file) => existsSync(file));";
const EARLIER_ASIDE = "if (existsSync(asideTarget(file, now))) throw new Error(`calmer: ${asideTarget(file, now)} already exists, so ${path} stays where it is`);";

const RECORD_TESTS = "tests/request/changelog-record.test.mjs";
const RECORD_SOURCE = "plugins/calmer/skills/calmer/scripts/commands/validate-release/request-layer.mjs";
const MISSING_RECORD = "if (!existsSync(recordPath)) return [`${CHANGELOG_RECORD} is missing; the GitHub changelogs must be re-read before this layer ships (${CHANGELOG_DECISION})`];";
const MISSING_SOURCE = "if (!isObject(source)) return [`${label} is missing`];";
const record = (name) => killer(RECORD_TESTS, name);

export const rows = [
  { id: "m760-an-unreadable-store-is-no-repair-candidate", mutant: "M760", defect: "cleanup does not offer a store that cannot be read, such as one with a stray journal, so doctor tells the user to run a repair that skips it", killedBy: [CANDIDATES], edits: [swap(STORE, REPAIRABLE, 'const REPAIRABLE = new Set(["damaged", "format"]);')] },
  { id: "m760-a-foreign-format-store-is-no-repair-candidate", mutant: "M760", defect: "cleanup does not offer a store that another version of calmer made, so the repair that the error names does nothing for it", killedBy: [CANDIDATES], edits: [swap(STORE, REPAIRABLE, 'const REPAIRABLE = new Set(["damaged", "unreadable"]);')] },
  { id: "m760-a-damaged-store-is-no-repair-candidate", mutant: "M760", defect: "cleanup does not offer a damaged store, which is the one case that doctor and the store error send the user to repair", killedBy: [CANDIDATES], edits: [swap(STORE, REPAIRABLE, 'const REPAIRABLE = new Set(["unreadable", "format"]);')] },
  { id: "m760-every-store-is-a-repair-candidate", mutant: "M760", defect: "cleanup offers every store, so a healthy, a new and a held store would be moved aside too", killedBy: [CANDIDATES], edits: [swap(STORE, CANDIDATE_PUSH, "found.push({ ...store, state, detail });")] },
  { id: "m760-the-journal-stays-behind", mutant: "M760", defect: "moving a store aside leaves its journal where it was, so the next store starts beside a journal that belongs to the old file", killedBy: [WITH_JOURNAL], edits: [swap(STORE, JOURNAL_FIRST, "const files = [path].filter((file) => existsSync(file));")] },
  { id: "m760-an-earlier-aside-file-is-not-guarded", mutant: "M760", defect: "moving a store aside does not check for an earlier aside file, so the store is removed after a copy that never happened", killedBy: [NO_OVERWRITE], edits: [swap(STORE, EARLIER_ASIDE, "")] },
  { id: "m761-a-missing-changelog-record-passes", mutant: "M761", defect: "the release check passes when no wave-0 changelog record exists, so the slice ships without anyone having re-read the GitHub changelogs", killedBy: [record("without the wave-0 changelog record the release check fails and names the path")], edits: [swap(RECORD_SOURCE, MISSING_RECORD, "if (!existsSync(recordPath)) return [];")] },
  { id: "m761-a-record-for-another-api-version-passes", mutant: "M761", defect: "the release check accepts a record written for another API version, so bumping the pinned version needs no new read of the changelogs", killedBy: [record("a record for another API version than the transport sends fails and names both")], edits: [swap(RECORD_SOURCE, "record.apiVersion !== transportVersion", "record.apiVersion === undefined")] },
  { id: "m761-a-gap-after-the-version-date-passes", mutant: "M761", defect: "the release check accepts a read that starts after the API version date, so the entries between the version and the first one read stay unread", killedBy: [record("the release check rejects a source that starts after the API version date")], edits: [swap(RECORD_SOURCE, "source.readFrom > record.apiVersion", "false")] },
  { id: "m761-a-missing-source-passes", mutant: "M761", defect: "the release check accepts a record that holds only one of the two changelogs", killedBy: [record("the release check rejects no GraphQL source"), record("the release check rejects no REST source")], edits: [swap(RECORD_SOURCE, MISSING_SOURCE, "if (!isObject(source)) return [];")] },
  { id: "m761-an-uncovered-kind-passes", mutant: "M761", defect: "the release check accepts a record that found nothing of a kind the spec names, such as removed APIs", killedBy: [record("the release check rejects no finding of kind removed"), record("the release check rejects no finding of kind deprecated")], edits: [swap(RECORD_SOURCE, "!covered.has(kind)", "false")] },
];
