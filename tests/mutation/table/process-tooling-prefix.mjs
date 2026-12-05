const GUARD = "tests/tools/openspec/guards/prefix.mjs";
const RESOLVER = "tests/tools/openspec/lib/branch-change.mjs";
const BRANCH_TESTS = "tests/openspec/prefix-branch.test.mjs";

const swap = (file, find, replace) => ({ file, find, replace });
const killer = (test) => ({ file: BRANCH_TESTS, test });

const LONGEST = killer("a suffixed branch is checked against the longest ownership id");
const LONGER_ID = killer("an id that starts a longer id does not take the branch of the longer id");
const NAMES_NO_CHANGE = killer("a branch whose name fits no ownership id is refused whatever it changes");
const NO_OWNERSHIP_FILES = killer("a base tip without ownership files refuses every branch name");
const NOT_TYPED = killer("a branch name that is not <type>/<name> is refused");
const OWNERSHIP_PASSES = killer("a chore/ownership branch that changes only files under openspec/ownership passes");
const OWNERSHIP_OUTSIDE = killer("a chore/ownership branch is refused for each changed path outside openspec/ownership");
const OWNERSHIP_EMPTY = killer("a chore/ownership branch with an empty diff is refused");

export const rows = [
  {
    id: "m490-a-branch-that-names-no-change-passes",
    mutant: "M490",
    defect: "the prefix guard returns no findings for a branch whose name fits no id in openspec/ownership, so a mistyped, unknown or suffixed branch id passes whatever it touches",
    killedBy: [NAMES_NO_CHANGE, NO_OWNERSHIP_FILES],
    edits: [swap(GUARD, "return [unnamedFinding(branch, base, found.rest)];", "return [];")],
  },
  {
    id: "m491-a-branch-without-a-type-passes",
    mutant: "M491",
    defect: "the prefix guard returns no findings for a branch name that is not <type>/<name>",
    killedBy: [NOT_TYPED],
    edits: [swap(GUARD, "return [untypedFinding(branch)];", "return [];")],
  },
  {
    id: "m492-the-shortest-matching-id-wins",
    mutant: "M492",
    defect: "the prefix guard picks the shortest ownership id that fits a branch name, so contribute-fix-back is checked against the prefixes of contribute",
    killedBy: [LONGEST, LONGER_ID],
    edits: [swap(RESOLVER, "b.length - a.length", "a.length - b.length")],
  },
  {
    id: "m493-an-id-matches-the-start-of-a-longer-word",
    mutant: "M493",
    defect: "the prefix guard lets an ownership id match the start of any word in the branch name, so fix/doctors is checked as doctor instead of refused",
    killedBy: [NAMES_NO_CHANGE],
    edits: [swap(RESOLVER, "rest.startsWith(`${id}-`)", "rest.startsWith(id)")],
  },
  {
    id: "m494-an-ownership-branch-may-change-any-path",
    mutant: "M494",
    defect: "the prefix guard accepts a chore/ownership-* branch whatever paths it changes, so an ownership branch can carry code",
    killedBy: [OWNERSHIP_OUTSIDE],
    edits: [swap(GUARD, "return paths.filter((path) => !path.startsWith(OWNERSHIP_FOLDER)).map(ownershipPathFinding);", "return [];")],
  },
  {
    id: "m495-an-ownership-branch-with-an-empty-diff-passes",
    mutant: "M495",
    defect: "the prefix guard accepts a chore/ownership-* branch that changes nothing",
    killedBy: [OWNERSHIP_EMPTY],
    edits: [swap(GUARD, "return [emptyFinding(branch)];", "return [];")],
  },
  {
    id: "m496-an-ownership-branch-is-resolved-as-a-change",
    mutant: "M496",
    defect: "the prefix guard no longer sets a chore/ownership-* branch apart before it looks for an id, so the branch is refused as one that names no change",
    killedBy: [OWNERSHIP_PASSES],
    edits: [swap(RESOLVER, 'if (OWNERSHIP_BRANCH.test(branch)) return { kind: "ownership" };', "")],
  },
];
