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
const NO_PS_RECORDS = `${INIT}/records.mjs`;
const NO_PS_INSTALL_LINE = killer("tests/init/records.test.mjs", "a machine with no ps gets the install line and no record");
const WARNS_AT_INIT = killer(NAMING_TEST, "a custom title without a type part warns at init when merges squash");
const THIS_RUN_COUNTS = killer(NAMING_TEST, "the merge style of this run counts, not the one stored before");
const RECHECKS_STORED = killer(NAMING_TEST, "a change of merge style checks the custom title that is already stored");
const SAYS_GIT_MISSING = killer(NAMING_TEST, "when git cannot run, the answer is saved and the line says the branch names were not checked");
const CALMER_YIELDS_TEMPLATE = killer("tests/init/overlap-topics.test.mjs", "the five yielding topics write the values the spec names");
const CALMER_BEATS_ORG = killer("tests/init/overlap-flow.test.mjs", "the answer Calmer's pattern at the repository beats a custom pattern of the organization");
const SHOWS_G1 = killer(NOTES_TEST, "the defaults place shows note G1 once, right before the card question");
const NO_G2_WHEN_CAREFUL = killer(NOTES_TEST, "the project place shows no note while the effective card is Careful team");
const NO_NOTE_ELSEWHERE = killer(NOTES_TEST, "a category that does not hold the card question carries neither note");

const BANNER_NAMES = killer("tests/init/session-context.test.mjs", "M119: every known hook switch and git variable is named once, and HOME, PATH and SHELL never are");
const BANNER_HOMES = killer("tests/init/session-context.test.mjs", "M118: each of the three client home variables is named when it points away from the default folder");
const HOME_TEST = "tests/init/home.test.mjs";
const REFUSES_UNKNOWN_TERMINAL = killer(HOME_TEST, "init under a client or with no terminal refuses to write the sentinel");
const KEEPS_RACED_SENTINEL = killer(HOME_TEST, "a sentinel that appears while init decides is never overwritten");
const STOPS_ON_LOST_RACE = killer(HOME_TEST, "a racing init that loses the sentinel stops with exit 4 and writes no settings");
const HOME_NEEDS_USER = killer(HOME_TEST, "a refused or declined home ends init with exit 4, the needs-the-user code");
const LOCK_LINES = `${INIT}/lock-lines.mjs`;
const MISSING_LOCK_ROW = killer("tests/init/lock-lines.test.mjs", "M162: a lock key that the registry has no row for reads as ask, so it never shows as open");
const NEVER_IS_CLOSED = killer("tests/init/lock-lines.test.mjs", "M162: never is a closed answer, so a repository that forbids merging is not warned about");
const BANNER_GIT_VARIABLES = ["GIT_CONFIG_PARAMETERS", "GIT_CONFIG_GLOBAL", "GIT_CONFIG_SYSTEM", "GIT_CONFIG_NOSYSTEM", "GIT_DIR", "GIT_COMMON_DIR", "GIT_WORK_TREE"];
const bannerMissesGitVariable = (name) => ({ id: `m119-the-banner-misses-${name.toLowerCase().replaceAll("_", "-")}`, mutant: "M119", defect: `the banner does not name ${name} when it is set in the launch environment, so a user whose git settings moved never learns it`, killedBy: [BANNER_NAMES], edits: [swap(`${SCRIPTS}/core/context/session.mjs`, `"${name}", `, "")] });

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
const DOCTOR_LOCKS_TEST = "tests/init/doctor-lock-not-set-up.test.mjs";
const DOCTOR_GLOBAL_ONLY = "doctor in a repository that is not set up shows only the global locks the hook enforces there";
export const rows = [
  { id: "m422-doctor-never-says-not-set-up", mutant: "M422", defect: "doctor never shows the line that the repo is not set up here, so a user in a repo that init never ran in gets a clean report", killedBy: [SAYS_NOT_SET_UP], edits: [swap(DOCTOR_INIT, "const repoSetUp = ports.identity == null ? undefined : isActive(repoLayer);", "const repoSetUp = undefined;")] },
  { id: "m600-init-never-checks-naming", mutant: "M600", defect: "init saves a naming pattern without rendering its previews or its warnings, so a title with no type part under squash passes unwarned", killedBy: [WARNS_AT_INIT], edits: [swap(APPLY, "const notes = [...identified, ...namingLines(env, state, writes)];", "const notes = [...identified];")] },
  { id: "m601-init-checks-the-stored-merge-style", mutant: "M601", defect: "the naming check at init reads the settings stored before this run, so an answer given in the same run is judged against the old merge style", killedBy: [THIS_RUN_COUNTS], edits: [swap(NAMING_CHECK, "const layers = layersAfter(state.layers, state.scope, writes);", "const layers = state.layers;")] },
  { id: "m602-init-skips-the-stored-custom-pattern", mutant: "M602", defect: "changing the merge style, the key pattern or the tracker does not re-check a custom pattern that is already stored", killedBy: [RECHECKS_STORED], edits: [swap(NAMING_CHECK, "(settingsChanged && optionOf(kind, valueOf(`naming.${kind}`)) === \"custom\")", "false")] },
  { id: "m603-init-hides-that-git-did-not-run", mutant: "M603", defect: "when git cannot run, init says nothing, so the user thinks the branch names were checked against git's rules", killedBy: [SAYS_GIT_MISSING], edits: [swap(NAMING_CHECK, "skipped.add(name);", "void name;")] },
  { id: "m159-no-ps-shows-the-line-of-a-missing-record", mutant: "M159", defect: "init shows the line that asks for a terminal run, and not the install line of copy item 74, when the machine has no ps", killedBy: [NO_PS_INSTALL_LINE], edits: [swap(NO_PS_RECORDS, "lines: [NO_PS_LINE] };", "lines: [MISSING_RECORD_LINE] };")] },
  { id: "m159-no-ps-still-writes-a-record", mutant: "M159", defect: "init does not stop when the machine has no ps, so it writes a record for a program that is not there and prints no install line", killedBy: [NO_PS_INSTALL_LINE], edits: [swap(NO_PS_RECORDS, 'if (psPath === null) return { status: "no-ps", wrote: [], psFromPath: false, lines: [NO_PS_LINE] };\n', "")] },
  { id: "m604-calmer-pattern-has-no-template", mutant: "M604", defect: "the overlap answer Calmer's pattern for branch names stores a bare template mode, so an organization's custom template wins over the project's explicit answer", killedBy: [CALMER_YIELDS_TEMPLATE, CALMER_BEATS_ORG], edits: [swap(OVERLAP_DATA, "\"calmer\": { \"mode\": \"template\", \"template\": \"[<type>/][<key>-]<title:max40>\" }", "\"calmer\": { \"mode\": \"template\" }")] },
  { id: "m605-defaults-place-never-shows-g1", mutant: "M605", defect: "the note about locks in repos where Calmer is not set up is never shown at your defaults", killedBy: [SHOWS_G1], edits: [swap(LOCK_NOTES, "if (state.scope === \"global\") return \"G1\";", "if (state.scope === \"global\") return null;")] },
  { id: "m606-project-always-shows-g2", mutant: "M606", defect: "the project place warns that agents may act on their own even when the effective card is Careful team", killedBy: [NO_G2_WHEN_CAREFUL], edits: [swap(LOCK_NOTES, "return currentOption(state.copy.questions.get(CARD_QUESTION), state) === CAREFUL ? null : \"G2\";", "return \"G2\";")] },
  { id: "m607-lock-note-leaks-into-other-topics", mutant: "M607", defect: "the lock notes are added to a list of questions that does not hold the card question", killedBy: [NO_NOTE_ELSEWHERE], edits: [swap(LOCK_NOTES, "if (!questions.some((question) => question.id === CARD_QUESTION)) return [];", "if (questions.length < 0) return [];")] },
  { id: "m1003-suggests-every-reviewer", mutant: "M1003", defect: "init suggests every person who reviewed one of the last 30 pull requests and not only those who reviewed 3 or more", killedBy: [SUGGESTS_REGULARS], edits: [swap(SUGGEST, "person.reviewed >= MINIMUM_REVIEWED", "person.reviewed >= 1")] },
  { id: "m1004-reads-the-history-for-every-category", mutant: "M1004", defect: "init reads the pull request history whenever the review question could be live, also when the user asks about another category or only lists the menu", killedBy: [READS_ONLY_FOR_REVIEW], edits: [swap(SUGGEST, "categories.includes(question.category) && ", "")] },
  { id: "m1005-a-failed-history-read-is-silent", mutant: "M1005", defect: "a failed read of the pull request history leaves the suggestion out and says nothing, so the user believes nobody reviewed their pull requests", killedBy: [SAYS_HISTORY_UNREAD], edits: [swap(SUGGEST, "warnings: [unreadLine(state.identity, error)]", "warnings: []")] },
  { id: "m1006-the-settings-are-read-for-your-defaults", mutant: "M1006", defect: "init reads the GitHub settings of a repository when the user sets their own defaults, where no repository is chosen", killedBy: [READS_NOTHING_FOR_DEFAULTS], edits: [swap(HOST_FACTS, 'if (state.scope !== "repo") return [];', "")] },
  { id: "m1007-a-failed-settings-read-is-silent", mutant: "M1007", defect: "a failed read of the GitHub settings leaves Q1.2 and Q3.2 out and says nothing, so the user never learns why they were not asked", killedBy: [SAYS_SETTINGS_UNREAD], edits: [swap(HOST_FACTS, "warnings: [unreadLine(state.identity, pending, error)]", "warnings: []")] },
  ...BANNER_GIT_VARIABLES.map(bannerMissesGitVariable),
  { id: "m119-the-banner-names-the-shell", mutant: "M119", defect: "the banner names SHELL as a hook switch, so every launch environment that sets a shell shows a warning", killedBy: [BANNER_NAMES], edits: [swap(`${SCRIPTS}/core/context/session.mjs`, '"OVERCOMMIT_DISABLE"]', '"OVERCOMMIT_DISABLE", "SHELL"]')] },
  { id: "m118-the-banner-misses-the-omp-home", mutant: "M118", defect: "the banner does not name PI_CODING_AGENT_DIR, so a moved OMP settings folder, whose files the locks protect, is never shown", killedBy: [BANNER_HOMES], edits: [swap(`${SCRIPTS}/core/context/session.mjs`, ', ["PI_CODING_AGENT_DIR", join(".omp", "agent")]', "")] },
  { id: "m161-an-unknown-terminal-writes-the-sentinel", mutant: "M161", defect: "init writes the home sentinel when it cannot tell whether it runs in a terminal, so a program that hides its terminal chooses the home", killedBy: [REFUSES_UNKNOWN_TERMINAL], edits: [swap(`${INIT}/home.mjs`, "if (ancestor !== null || isTerminal !== true) return refused(NOT_FROM_CLIENT);", "if (ancestor !== null || isTerminal === false) return refused(NOT_FROM_CLIENT);")] },
  { id: "m161-the-sentinel-is-written-over-a-racing-one", mutant: "M161", defect: "init writes the first sentinel without the exclusive create, so a sentinel that another process planted a moment before is replaced", killedBy: [KEEPS_RACED_SENTINEL], edits: [swap(`${INIT}/home.mjs`, 'if (sentinel.state === "missing") {\n    if (!atomic.createExclusive("sentinel", path, Buffer.from(`${home}\\n`)).created) return refused(raceRefusal);\n  } else await atomic.writeKind("sentinel", path, `${home}\\n`);', 'await atomic.writeKind("sentinel", path, `${home}\\n`);')] },
  { id: "m1260-a-lost-sentinel-race-goes-on", mutant: "M1260", defect: "init ignores that its exclusive create of the sentinel lost the race and goes on with its own home, so the settings are written into a home that the sentinel does not name", killedBy: [KEEPS_RACED_SENTINEL, STOPS_ON_LOST_RACE], edits: [swap(`${INIT}/home.mjs`, 'if (!atomic.createExclusive("sentinel", path, Buffer.from(`${home}\\n`)).created) return refused(raceRefusal);', 'atomic.createExclusive("sentinel", path, Buffer.from(`${home}\\n`));')] },
  { id: "m1261-a-refused-home-exits-as-an-error", mutant: "M1261", defect: "init ends a refused or declined home with the error exit 1, so a caller cannot tell that the user must act from a failure of Calmer", killedBy: [HOME_NEEDS_USER], edits: [swap(`${INIT}/run.mjs`, 'return { stop: { exit: EXIT.needsUser, lines: home.lines', 'return { stop: { exit: EXIT.error, lines: home.lines')] },
  { id: "m162-a-missing-lock-row-reads-as-open", mutant: "M162", defect: "doctor reads a lock key with no registry row as allow, so the lock line warns that a lock is open when nothing was opened", killedBy: [MISSING_LOCK_ROW], edits: [swap(LOCK_LINES, ': "ask"]));', ': "allow"]));')] },
  { id: "m162-never-is-not-a-closed-answer", mutant: "M162", defect: "doctor counts never as an open answer, so a repository that forbids merging gets the warning for an opened lock", killedBy: [NEVER_IS_CLOSED], edits: [swap(LOCK_LINES, 'Object.freeze(["ask", "never"])', 'Object.freeze(["ask"])')] },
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
  { id: "m1120-the-codex-send-rule-is-named-by-another-word", mutant: "M1120", defect: "the Codex rule that forbids the send of a contribution is named by another word than the stored kind of the send, so the id of a rule that the owner reads in the rules file and in the tests changes with a typo", killedBy: [killer("tests/init/codex-rules.test.mjs", "the rules file holds a forbidden prefix rule for calmer contribute send --apply in its short and long forms")], edits: [swap(`${INIT}/codex-rules.mjs`, 'rule(SEND_KIND, "forbidden"', 'rule("contribute-sent", "forbidden"')] },
  { id: "m1277-doctor-lists-the-layers-in-a-repository-that-is-not-set-up", mutant: "M1277", defect: "doctor shows the posture from the defaults and every layer for a repository that is not set up, though the hooks enforce only the global entries there", killedBy: [killer(DOCTOR_LOCKS_TEST, DOCTOR_GLOBAL_ONLY)], edits: [swap(DOCTOR_INIT, "if (repoSetUp === false) return", "if (false) return")] },
  { id: "m1278-doctor-shows-scoped-where-the-hook-asks", mutant: "M1278", defect: "doctor shows a scoped global lock of a repository that is not set up as scoped, though the hooks enforce ask there", killedBy: [killer(DOCTOR_LOCKS_TEST, DOCTOR_GLOBAL_ONLY)], edits: [swap(LOCK_LINES, 'found.value === "scoped" ? "ask" : found.value', "found.value")] },
  { id: "m1279-doctor-shows-a-commit-lock-the-hooks-never-enforce", mutant: "M1279", defect: "doctor shows a global commit lock for a repository that is not set up, though the hooks enforce no commit lock there", killedBy: [killer(DOCTOR_LOCKS_TEST, DOCTOR_GLOBAL_ONLY)], edits: [swap(LOCK_LINES, "LOCK_KEYS.filter((lock) => lock !== NOT_ENFORCED_WITHOUT_SETUP)", "LOCK_KEYS")] },
];
