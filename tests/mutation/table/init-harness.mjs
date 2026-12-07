const SCRIPTS = "plugins/calmer/skills/calmer/scripts";
const DOCTOR_INIT = `${SCRIPTS}/core/doctor-checks/init-harness.mjs`;
const INIT = `${SCRIPTS}/core/init`;
const APPLY = `${INIT}/apply.mjs`;
const NAMING_CHECK = `${INIT}/naming-check.mjs`;
const LOCK_NOTES = `${INIT}/lock-notes.mjs`;
const OVERLAP_DATA = "plugins/calmer/skills/calmer/assets/data/overlap-topics.json";

const swap = (file, find, replace) => ({ file, find, replace });
const killer = (file, test) => ({ file, test });

const SAYS_NOT_SET_UP = killer("tests/init/not-set-up-here.test.mjs", "doctorChecks tells the user the repo is not set up here when the repo layer is not active");
const NAMING_TEST = "tests/init/naming-check.test.mjs";
const NOTES_TEST = "tests/init/lock-notes.test.mjs";
const WARNS_AT_INIT = killer(NAMING_TEST, "a custom title without a type part warns at init when merges squash");
const THIS_RUN_COUNTS = killer(NAMING_TEST, "the merge style of this run counts, not the one stored before");
const RECHECKS_STORED = killer(NAMING_TEST, "a change of merge style checks the custom title that is already stored");
const SAYS_GIT_MISSING = killer(NAMING_TEST, "when git cannot run, the answer is saved and the line says the branch names were not checked");
const CALMER_YIELDS_TEMPLATE = killer("tests/init/overlap-topics.test.mjs", "the five yielding topics write the values the spec names");
const CALMER_BEATS_ORG = killer("tests/init/overlap-flow.test.mjs", "the answer Calmer's pattern at the repository beats a custom pattern of the organization");
const SHOWS_G1 = killer(NOTES_TEST, "the defaults place shows note G1 once, right before the card question");
const NO_G2_WHEN_CAREFUL = killer(NOTES_TEST, "the project place shows no note while the effective card is Careful team");
const NO_NOTE_ELSEWHERE = killer(NOTES_TEST, "a category that does not hold the card question carries neither note");

const SUGGEST = `${INIT}/reviewer-suggest.mjs`;
const HOST_FACTS = `${INIT}/host-facts.mjs`;
const SUGGEST_TEST = "tests/init/reviewer-suggest.test.mjs";
const HOST_FACTS_TEST = "tests/init/host-facts.test.mjs";
const SUGGESTS_REGULARS = killer(SUGGEST_TEST, "Q4.2 is preceded by one line per person who reviewed 3 or more of the last 30 pull requests");
const READS_ONLY_FOR_REVIEW = killer(SUGGEST_TEST, "the history is read once, and only when the review questions are asked");
const SAYS_HISTORY_UNREAD = killer(SUGGEST_TEST, "a history read that fails leaves the suggestion out, keeps Q4.2 and says why once");
const READS_NOTHING_FOR_DEFAULTS = killer(HOST_FACTS_TEST, "your defaults and a profile without the capability read nothing");
const SAYS_SETTINGS_UNREAD = killer(HOST_FACTS_TEST, "a settings read that fails leaves both questions out and the result says why");

const SESSION = `${SCRIPTS}/core/context/session.mjs`;
const SESSION_TEST = "tests/init/session-context.test.mjs";
const TRAILING_COUNTS = killer(SESSION_TEST, "I5: lines that follow the lock sentence count inside the 8,000 characters");
const OVERSIZE_DROPPED = killer(SESSION_TEST, "I5: lines after the lock sentence that cannot fit beside it are dropped from the end");
const HEADER_ROOM = killer(SESSION_TEST, "I5: a line after the lock sentence leaves room for the header and the cut note");
const PS_RECORDS_SRC = `${INIT}/records.mjs`;
const PS_RECORDS_TEST = "tests/init/records.test.mjs";
const PS_FIXED_ORDER = killer(PS_RECORDS_TEST, "the two fixed paths of ps are /bin/ps first and /usr/bin/ps second");
const PS_NEEDS_EXECUTE_BIT = killer(PS_RECORDS_TEST, "a file without the execute bit and a folder are never a runnable ps");
const PS_FROM_PATH_REPORTED = killer(PS_RECORDS_TEST, "a ps that only the hardened PATH holds is reported as from the path, and a fixed ps is not");
export const rows = [
  { id: "m422-doctor-never-says-not-set-up", mutant: "M422", defect: "doctor never shows the line that the repo is not set up here, so a user in a repo that init never ran in gets a clean report", killedBy: [SAYS_NOT_SET_UP], edits: [swap(DOCTOR_INIT, "const repoSetUp = ports.identity == null ? undefined : isActive(repoLayer);", "const repoSetUp = undefined;")] },
  { id: "m600-init-never-checks-naming", mutant: "M600", defect: "init saves a naming pattern without rendering its previews or its warnings, so a title with no type part under squash passes unwarned", killedBy: [WARNS_AT_INIT], edits: [swap(APPLY, "const notes = [...identified, ...namingLines(env, state, writes)];", "const notes = [...identified];")] },
  { id: "m601-init-checks-the-stored-merge-style", mutant: "M601", defect: "the naming check at init reads the settings stored before this run, so an answer given in the same run is judged against the old merge style", killedBy: [THIS_RUN_COUNTS], edits: [swap(NAMING_CHECK, "const layers = layersAfter(state.layers, state.scope, writes);", "const layers = state.layers;")] },
  { id: "m602-init-skips-the-stored-custom-pattern", mutant: "M602", defect: "changing the merge style, the key pattern or the tracker does not re-check a custom pattern that is already stored", killedBy: [RECHECKS_STORED], edits: [swap(NAMING_CHECK, "(settingsChanged && optionOf(kind, valueOf(`naming.${kind}`)) === \"custom\")", "false")] },
  { id: "m603-init-hides-that-git-did-not-run", mutant: "M603", defect: "when git cannot run, init says nothing, so the user thinks the branch names were checked against git's rules", killedBy: [SAYS_GIT_MISSING], edits: [swap(NAMING_CHECK, "skipped.add(name);", "void name;")] },
  { id: "m604-calmer-pattern-has-no-template", mutant: "M604", defect: "the overlap answer Calmer's pattern for branch names stores a bare template mode, so an organization's custom template wins over the project's explicit answer", killedBy: [CALMER_YIELDS_TEMPLATE, CALMER_BEATS_ORG], edits: [swap(OVERLAP_DATA, "\"calmer\": { \"mode\": \"template\", \"template\": \"[<type>/][<key>-]<title:max40>\" }", "\"calmer\": { \"mode\": \"template\" }")] },
  { id: "m605-defaults-place-never-shows-g1", mutant: "M605", defect: "the note about locks in repos where Calmer is not set up is never shown at your defaults", killedBy: [SHOWS_G1], edits: [swap(LOCK_NOTES, "if (state.scope === \"global\") return \"G1\";", "if (state.scope === \"global\") return null;")] },
  { id: "m606-project-always-shows-g2", mutant: "M606", defect: "the project place warns that agents may act on their own even when the effective card is Careful team", killedBy: [NO_G2_WHEN_CAREFUL], edits: [swap(LOCK_NOTES, "return currentOption(state.copy.questions.get(CARD_QUESTION), state) === CAREFUL ? null : \"G2\";", "return \"G2\";")] },
  { id: "m607-lock-note-leaks-into-other-topics", mutant: "M607", defect: "the lock notes are added to a list of questions that does not hold the card question", killedBy: [NO_NOTE_ELSEWHERE], edits: [swap(LOCK_NOTES, "if (!questions.some((question) => question.id === CARD_QUESTION)) return [];", "if (questions.length < 0) return [];")] },
  { id: "m1003-suggests-every-reviewer", mutant: "M1003", defect: "init suggests every person who reviewed one of the last 30 pull requests and not only those who reviewed 3 or more", killedBy: [SUGGESTS_REGULARS], edits: [swap(SUGGEST, "person.reviewed >= MINIMUM_REVIEWED", "person.reviewed >= 1")] },
  { id: "m1004-reads-the-history-for-every-category", mutant: "M1004", defect: "init reads the pull request history whenever the review question could be live, also when the user asks about another category or only lists the menu", killedBy: [READS_ONLY_FOR_REVIEW], edits: [swap(SUGGEST, "categories.includes(question.category) && ", "")] },
  { id: "m1005-a-failed-history-read-is-silent", mutant: "M1005", defect: "a failed read of the pull request history leaves the suggestion out and says nothing, so the user believes nobody reviewed their pull requests", killedBy: [SAYS_HISTORY_UNREAD], edits: [swap(SUGGEST, "warnings: [unreadLine(state.identity, error)]", "warnings: []")] },
  { id: "m1006-the-settings-are-read-for-your-defaults", mutant: "M1006", defect: "init reads the GitHub settings of a repository when the user sets their own defaults, where no repository is chosen", killedBy: [READS_NOTHING_FOR_DEFAULTS], edits: [swap(HOST_FACTS, 'if (state.scope !== "repo") return [];', "")] },
  { id: "m1007-a-failed-settings-read-is-silent", mutant: "M1007", defect: "a failed read of the GitHub settings leaves Q1.2 and Q3.2 out and says nothing, so the user never learns why they were not asked", killedBy: [SAYS_SETTINGS_UNREAD], edits: [swap(HOST_FACTS, "warnings: [unreadLine(state.identity, pending, error)]", "warnings: []")] },
  { id: "init-records-an-answer-that-overlaps-the-home", mutant: "M809", defect: "init does not compare the answer for the folder of working copies with the Calmer home, so a folder that is the home, lies inside it or holds it is recorded", killedBy: [killer("tests/init/worktrees-root.test.mjs", "D895: an answer that is the Calmer home, lies inside it or holds it is refused and nothing is written")], edits: [swap(`${INIT}/worktrees-root.mjs`, "worktreesRootOverlap(home, root) !== null", "false")] },
  { id: "init-refuses-every-answer-for-the-folder", mutant: "M810", defect: "init reads the verdict null as an overlap, so the legacy worktrees folder of the home and a folder beside the home are refused too", killedBy: [killer("tests/init/worktrees-root.test.mjs", "D895: the legacy worktrees folder of the home and a folder beside the home are accepted answers")], edits: [swap(`${INIT}/worktrees-root.mjs`, "worktreesRootOverlap(home, root) !== null", "worktreesRootOverlap(home, root) !== undefined")] },
  { id: "m981-the-cap-ignores-the-lines-after-the-lock-sentence", mutant: "M981", defect: "the 8,000 character cap does not count the lines that the launcher adds after the lock sentence, so the session context passes the cap that the spec sets", killedBy: [TRAILING_COUNTS], edits: [swap(SESSION, "const room = SESSION_MAX - tail.length - 1 - after.length;", "const room = SESSION_MAX - tail.length - 1;")] },
  { id: "m981-lines-that-cannot-fit-are-all-kept", mutant: "M981", defect: "a line after the lock sentence that does not fit is kept, so a long notice pushes the context past the cap or cuts the header", killedBy: [OVERSIZE_DROPPED, HEADER_ROOM], edits: [swap(SESSION, "budget -= line.length + 1;", "budget -= 0;")] },
  { id: "m981-the-header-and-cut-note-get-no-room", mutant: "M981", defect: "the lines after the lock sentence may take the room of the header and the cut note, so the header of the context is cut", killedBy: [HEADER_ROOM], edits: [swap(SESSION, "let budget = SESSION_MAX - tailLength - 1 - HEADER.length - CUT_NOTE.length;", "let budget = SESSION_MAX - tailLength - 1;")] },
  { id: "m981-a-dropped-line-does-not-mark-the-context-cut", mutant: "M981", defect: "a line after the lock sentence that is dropped leaves the result marked as not cut, so nobody learns that the notice is missing", killedBy: [OVERSIZE_DROPPED, HEADER_ROOM], edits: [swap(SESSION, "truncated: bodyCut || shown.length < trailing.length", "truncated: bodyCut")] },
  { id: "m154-the-fixed-ps-paths-are-tried-in-the-wrong-order", mutant: "M154", defect: "the two fixed ps paths are tried with /usr/bin/ps first, so the record takes another ps than the spec names", killedBy: [PS_FIXED_ORDER], edits: [swap(PS_RECORDS_SRC, "Object.freeze([\"/bin/ps\", \"/usr/bin/ps\"])", "Object.freeze([\"/usr/bin/ps\", \"/bin/ps\"])")] },
  { id: "m154-a-file-that-cannot-run-counts-as-ps", mutant: "M154", defect: "a file without the execute bit counts as a runnable ps, so the record keeps a path that cannot run", killedBy: [PS_NEEDS_EXECUTE_BIT], edits: [swap(PS_RECORDS_SRC, "    accessSync(path, constants.X_OK);\n", "    accessSync(path, constants.F_OK);\n")] },
  { id: "m154-a-folder-counts-as-ps", mutant: "M154", defect: "a folder named ps counts as a runnable ps, so the record keeps a path that is no program", killedBy: [PS_NEEDS_EXECUTE_BIT], edits: [swap(PS_RECORDS_SRC, "    return statSync(path).isFile();", "    return statSync(path).isFile() || true;")] },
  { id: "m154-the-ps-from-the-path-is-not-reported", mutant: "M154", defect: "a ps that only the hardened PATH holds is recorded without saying that it came from the path, so doctor cannot warn that it is not a fixed system path", killedBy: [PS_FROM_PATH_REPORTED], edits: [swap(PS_RECORDS_SRC, "psFromPath: first?.fromPath === true, lines: [] };", "psFromPath: false, lines: [] };")] },
];
