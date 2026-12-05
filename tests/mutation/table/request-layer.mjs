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

export const rows = [
  { id: "m760-an-unreadable-store-is-no-repair-candidate", mutant: "M760", defect: "cleanup does not offer a store that cannot be read, such as one with a stray journal, so doctor tells the user to run a repair that skips it", killedBy: [CANDIDATES], edits: [swap(STORE, REPAIRABLE, 'const REPAIRABLE = new Set(["damaged", "format"]);')] },
  { id: "m760-a-foreign-format-store-is-no-repair-candidate", mutant: "M760", defect: "cleanup does not offer a store that another version of calmer made, so the repair that the error names does nothing for it", killedBy: [CANDIDATES], edits: [swap(STORE, REPAIRABLE, 'const REPAIRABLE = new Set(["damaged", "unreadable"]);')] },
  { id: "m760-a-damaged-store-is-no-repair-candidate", mutant: "M760", defect: "cleanup does not offer a damaged store, which is the one case that doctor and the store error send the user to repair", killedBy: [CANDIDATES], edits: [swap(STORE, REPAIRABLE, 'const REPAIRABLE = new Set(["unreadable", "format"]);')] },
  { id: "m760-every-store-is-a-repair-candidate", mutant: "M760", defect: "cleanup offers every store, so a healthy, a new and a held store would be moved aside too", killedBy: [CANDIDATES], edits: [swap(STORE, CANDIDATE_PUSH, "found.push({ ...store, state, detail });")] },
  { id: "m760-the-journal-stays-behind", mutant: "M760", defect: "moving a store aside leaves its journal where it was, so the next store starts beside a journal that belongs to the old file", killedBy: [WITH_JOURNAL], edits: [swap(STORE, JOURNAL_FIRST, "const files = [path].filter((file) => existsSync(file));")] },
  { id: "m760-an-earlier-aside-file-is-not-guarded", mutant: "M760", defect: "moving a store aside does not check for an earlier aside file, so the store is removed after a copy that never happened", killedBy: [NO_OVERWRITE], edits: [swap(STORE, EARLIER_ASIDE, "")] },
];
