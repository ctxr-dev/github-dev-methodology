const SCRIPTS = "plugins/calmer/skills/calmer/scripts";
const PROFILES = `${SCRIPTS}/core/registry/profiles.mjs`;
const SCRUM = "plugins/calmer/skills/calmer/assets/profiles/scrum.json";

const swap = (file, find, replace) => ({ file, find, replace });
const killer = (file, test) => ({ file, test });

const RULES = "tests/config/profile-rules.test.mjs";
const CMD_SET = `${SCRIPTS}/core/config/cmd-set.mjs`;
const ROWS = `${SCRIPTS}/core/registry/rows.mjs`;
const SET_COMMAND = "tests/config/set-command.test.mjs";
const REGISTRY = "tests/config/registry.test.mjs";
const STATE = `${SCRIPTS}/clients/state.mjs`;
const STATE_LOCKS = "tests/config/state-locks.test.mjs";
const UNSET_REPO_LOCKS = "a repository that is not set up gets the four global locks, with scoped read as ask";
const NO_ENTRY = "a lock with no entry in the global file does not count in a repository that is not set up";
const UNKNOWN_KEY = "a layer file with an unknown key reads without it and names the key, while a write of that key stays refused";
const IGNORED_DOCTOR = "doctorChecks warns once per layer that holds an unknown key and stays silent for a clean layer";
const REPO_LIST = `${SCRIPTS}/core/config/repo-list.mjs`;
const DOCTOR = `${SCRIPTS}/core/doctor-checks/config-registry.mjs`;
const PROFILES_TEST = "tests/config/profiles.test.mjs";
const INHERITED = "doctor counts a custom profile chosen in the global or the organization layer for each activated repository that inherits it";
const UNREADABLE_DOCTOR = "doctor names a layer it cannot read, so a profile that the layer chose is not missed in silence";
const UNREADABLE_PREVIEW = "a global write names a repository layer it cannot read instead of counting it as changed";
const WHOLE = "tests/config/whole-registry.test.mjs";
const PROVIDER = "plugins/calmer/skills/calmer/assets/registry/provider.json";
const BUDGET_TEST = "the API budget, the context pack size and the bot login allowlist are default-only rows that equal the constants the code uses";
const MOVE_WORK = "tests/config/move-work.test.mjs";
const CMD_MOVE = `${SCRIPTS}/core/config/cmd-move.mjs`;
const MOVE_RESUME = "config move that stops after the new layer is written finishes on the same apply and removes the old layer last";
const MOVE_DIFFERS = "config move refuses a new name whose layer differs from the old one";
const MOVE_PREVIEW = "tests/config/move-preview.test.mjs";
const MOVE_PREVIEW_SRC = `${SCRIPTS}/core/config/move-preview.mjs`;
const MOVE_VALUE = "config move --apply refuses when a value changed after the preview although the key names did not";
const EXPLAIN_GUARD = "tests/config/explain-move-guard.test.mjs";
const MOVE_REFUSALS = "config move refuses a missing source, an existing target, a bad name and the same name";

export const rows = [
  { id: "m770-scrum-drops-the-in-review-rule", mutant: "M770", defect: "the scrum profile no longer keeps a merged row In review, so the sprint review the profile promises never happens", killedBy: [killer(RULES, "only scrum keeps a merged row In review until the sprint review")], edits: [swap(SCRUM, "\"keepMergedInReview\": true", "\"keepMergedInReview\": false")] },
  { id: "m770-status-rule-ignores-the-tracker-ports", mutant: "M770", defect: "a profile may write a Status without the change host and the work items, so the write has no port to run on", killedBy: [killer(RULES, "a profile cannot write a Status without the change host and the work items")], edits: [swap(PROFILES, "STATUS_NEEDS.filter((name) => !profile.uses.includes(name))", "STATUS_NEEDS.filter(() => false)")] },
  { id: "m770-in-review-rule-without-a-status-write", mutant: "M770", defect: "a profile may keep merged rows In review while it never writes a Status, so the rule has nothing to keep", killedBy: [killer(RULES, "a profile cannot keep merged rows In review unless it writes the Status")], edits: [swap(PROFILES, "profile.keepMergedInReview === true && profile.statusFromVerdict !== true", "profile.keepMergedInReview === true && false")] },
  { id: "m771-unset-accepts-a-lock-key", mutant: "M771", defect: "config unset takes a lock key, so a lock is removed with no question to the user", killedBy: [killer(SET_COMMAND, "unset refuses a lock key and leaves the layer file as it was")], edits: [swap(CMD_SET, "if (key.startsWith(\"permissions.\")) return usageResult(`calmer: ${key} is a lock", "if (false) return usageResult(`calmer: ${key} is a lock")] },
  { id: "m772-row-accepts-any-since-stamp", mutant: "M772", defect: "a registry row may carry any since number, so a stamp that v2.0.0 does not define passes the load check", killedBy: [killer(REGISTRY, "since is the plain stamp 1 in v2.0.0 and no other number is accepted")], edits: [swap(ROWS, "row.since !== 1", "!Number.isInteger(row.since) || row.since < 1")] },
  { id: "m773-scoped-global-lock-stays-scoped-in-an-unset-repo", mutant: "M773", defect: "a scoped global lock reaches a repository that is not set up as scoped, so the repository gets no question where the spec asks one", killedBy: [killer(STATE_LOCKS, UNSET_REPO_LOCKS)], edits: [swap(STATE, "found.value === \"scoped\" ? \"ask\" : found.value", "found.value")] },
  { id: "m774-unset-repo-counts-a-lock-with-no-global-entry", mutant: "M774", defect: "a lock that the global file does not name counts as ask in a repository that is not set up, so a built-in default reaches a repository that the spec keeps silent", killedBy: [killer(STATE_LOCKS, NO_ENTRY)], edits: [swap(STATE, "if (found.source === \"global\" && ANSWERS.includes(found.value)) permissions[lock] = found.value === \"scoped\" ? \"ask\" : found.value;", "permissions[lock] = found.source === \"global\" && ANSWERS.includes(found.value) && found.value !== \"scoped\" ? found.value : \"ask\";")] },
  { id: "m775-unset-repo-state-ignores-the-global-file", mutant: "M775", defect: "the state of a repository that is not set up never reads the global locks, so a lock that the user wrote protects nothing there", killedBy: [killer(STATE_LOCKS, UNSET_REPO_LOCKS)], edits: [swap(STATE, "resolveGlobalOnly(global, registry, `permissions.${lock}`)", "resolveGlobalOnly(undefined, registry, `permissions.${lock}`)")] },
  { id: "m776-profile-usage-reads-only-the-repository-layer", mutant: "M776", defect: "doctor reads the profile of a repository from its own layer only, so a profile chosen in the global or the organization layer shows as unused", killedBy: [killer(PROFILES_TEST, INHERITED)], edits: [swap(REPO_LIST, "[own.set.profile, org.set.profile, global.set.profile]", "[own.set.profile]")] },
  { id: "m777-profile-usage-counts-a-repository-that-is-not-set-up", mutant: "M777", defect: "doctor lists a repository that is not set up as a user of a profile, though Calmer is silent there", killedBy: [killer(PROFILES_TEST, INHERITED)], edits: [swap(REPO_LIST, "if (!own.active) continue;", "")] },
  { id: "m778-doctor-hides-an-unreadable-layer", mutant: "M778", defect: "doctor never says that a layer could not be read, so a corrupt file hides the profile it chose", killedBy: [killer(PROFILES_TEST, UNREADABLE_DOCTOR)], edits: [swap(DOCTOR, "return [...lines, ...unreadable.map(unreadableLine)];", "return lines;")] },
  { id: "m779-preview-counts-an-unreadable-layer-as-changed", mutant: "M779", defect: "the preview of a global write counts a repository whose layer cannot be read as changed, though nobody can tell whether it overrides the key", killedBy: [killer(SET_COMMAND, UNREADABLE_PREVIEW)], edits: [swap(REPO_LIST, "if (own.unreadable) continue;", "")] },
  { id: "m779-preview-omits-the-unreadable-line", mutant: "M779", defect: "the preview does not tell the user that a repository layer could not be read", killedBy: [killer(SET_COMMAND, UNREADABLE_PREVIEW)], edits: [swap(CMD_SET, "if (preview.unreadable?.length > 0) lines.push(", "if (false) lines.push(")] },
  { id: "m930-api-budget-row-drifts-from-the-pacer", mutant: "M930", defect: "the registry row of the API budget names another burst than the pacer allows, so a reader of the registry is told a wrong budget", killedBy: [killer(WHOLE, BUDGET_TEST)], edits: [swap(PROVIDER, "\"burst\": 40,", "\"burst\": 41,")] },
  { id: "m931-pack-size-row-drifts-from-the-pack-limit", mutant: "M931", defect: "the registry row of the context pack size names another limit than the pack cuts at", killedBy: [killer(WHOLE, BUDGET_TEST)], edits: [swap(PROVIDER, "\"default\": 4000,", "\"default\": 4001,")] },
  { id: "m932-bot-allowlist-row-drifts-from-the-scoped-merge", mutant: "M932", defect: "the registry row of the bot login allowlist names another bot than the scoped merge trusts", killedBy: [killer(WHOLE, BUDGET_TEST)], edits: [swap(PROVIDER, "\"renovate[bot]\"", "\"renovate-fork[bot]\"")] },
  { id: "m933-move-rerun-refuses-its-own-new-layer", mutant: "M933", defect: "a config move that stopped after the new layer was written cannot be run again, so the user is left with two layers", killedBy: [killer(MOVE_WORK, MOVE_RESUME)], edits: [swap(CMD_MOVE, "isDeepStrictEqual(target.value, withScope(source.value, to))", "false")] },
  { id: "m934-move-accepts-a-different-layer-at-the-new-name", mutant: "M934", defect: "a config move takes a new name whose layer holds other settings as its own finished work, so the settings under the new name are lost", killedBy: [killer(MOVE_WORK, MOVE_DIFFERS)], edits: [swap(CMD_MOVE, "target.status === \"ok\" && isDeepStrictEqual(target.value, withScope(source.value, to))", "target.status === \"ok\"")] },
  { id: "m935-stale-preview-check-compares-key-names-only", mutant: "M935", defect: "a config move accepts a preview after a value of the old layer changed, because only the key names are compared, so the user moves settings that nobody agreed to", killedBy: [killer(MOVE_PREVIEW, MOVE_VALUE)], edits: [swap(MOVE_PREVIEW_SRC, " && digestOf(layer) === preview.layer_digest", "")] },
  { id: "m936-move-plan-accepts-an-existing-new-layer", mutant: "M936", defect: "a new move plan is written for a name that already has an identical layer, so the plan hides that the name is taken", killedBy: [killer(EXPLAIN_GUARD, MOVE_REFUSALS)], edits: [swap(CMD_MOVE, "if (!resume) throw", "if (false) throw")] },
  { id: "m937-write-drops-the-unknown-keys-of-a-layer", mutant: "M937", defect: "a config set rewrites the file without the keys that the registry does not list, so a key of a newer calmer is lost in silence", killedBy: [killer("tests/config/layers.test.mjs", UNKNOWN_KEY)], edits: [swap(`${SCRIPTS}/core/config/layers.mjs`, "set: { ...set, ...existing.unknown }", "set: { ...set }")] },
  { id: "m939-doctor-is-silent-about-an-ignored-key", mutant: "M939", defect: "doctor says nothing about a key that a layer holds and Calmer ignores, so a typo in a settings file stays unseen", killedBy: [killer(PROFILES_TEST, IGNORED_DOCTOR)], edits: [swap(DOCTOR, "layer.ignored?.length > 0", "false")] },
  { id: "config-set-accepts-a-root-that-overlaps-the-home", mutant: "M807", defect: "config set does not compare the worktrees root with the Calmer home, so a folder that is the home, lies inside it or holds it is previewed and stored", killedBy: [killer("tests/config/worktrees-root-lock.test.mjs", "D895: a worktrees root that is the Calmer home, lies inside it or holds it is refused and nothing is stored")], edits: [swap(CMD_SET, "worktreesRootOverlap(env.home, folder) !== null", "false")] },
  { id: "config-set-refuses-every-worktrees-root", mutant: "M808", defect: "config set reads the verdict null as an overlap, so the legacy worktrees folder of the home and a folder beside the home are refused too", killedBy: [killer("tests/config/worktrees-root-lock.test.mjs", "D895: the legacy worktrees folder of the Calmer home and a folder beside the home are valid roots")], edits: [swap(CMD_SET, "worktreesRootOverlap(env.home, folder) !== null", "worktreesRootOverlap(env.home, folder) !== undefined")] },
];
