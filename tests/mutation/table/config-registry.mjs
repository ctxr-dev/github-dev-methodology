const SCRIPTS = "plugins/calmer/skills/calmer/scripts";
const PROFILES = `${SCRIPTS}/core/registry/profiles.mjs`;
const SCRUM = "plugins/calmer/skills/calmer/assets/profiles/scrum.json";

const swap = (file, find, replace) => ({ file, find, replace });
const killer = (file, test) => ({ file, test });

const RULES = "tests/config/profile-rules.test.mjs";

export const rows = [
  { id: "m770-scrum-drops-the-in-review-rule", mutant: "M770", defect: "the scrum profile no longer keeps a merged row In review, so the sprint review the profile promises never happens", killedBy: [killer(RULES, "only scrum keeps a merged row In review until the sprint review")], edits: [swap(SCRUM, "\"keepMergedInReview\": true", "\"keepMergedInReview\": false")] },
  { id: "m770-status-rule-ignores-the-tracker-ports", mutant: "M770", defect: "a profile may write a Status without the change host and the work items, so the write has no port to run on", killedBy: [killer(RULES, "a profile cannot write a Status without the change host and the work items")], edits: [swap(PROFILES, "STATUS_NEEDS.filter((name) => !profile.uses.includes(name))", "STATUS_NEEDS.filter(() => false)")] },
  { id: "m770-in-review-rule-without-a-status-write", mutant: "M770", defect: "a profile may keep merged rows In review while it never writes a Status, so the rule has nothing to keep", killedBy: [killer(RULES, "a profile cannot keep merged rows In review unless it writes the Status")], edits: [swap(PROFILES, "profile.keepMergedInReview === true && profile.statusFromVerdict !== true", "profile.keepMergedInReview === true && false")] },
];
