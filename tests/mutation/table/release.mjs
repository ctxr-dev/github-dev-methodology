const README = "README.md";
const VERSIONS = "tests/release/lib/versions.mjs";
const CHANGELOG = "tests/release/lib/changelog.mjs";
const INTEGRITY = "tests/release/lib/integrity.mjs";
const LIMITS = "tests/release/lib/limits.mjs";
const DONE = "tests/release/lib/done.mjs";
const SHIPPED = "tests/release/lib/shipped.mjs";
const SCRIPTS = "tests/release/lib/scripts.mjs";
const PROBLEMS = "tests/release/lib/problems.mjs";
const PATHS = "tests/release/lib/paths.mjs";
const DOCS_PIN = "tests/release/lib/docs-pin.mjs";
const RUNBOOK_SCRIPTS = "tests/release/lib/runbook-scripts.mjs";
const DEV_CALMER = "tests/tools/dev/calmer.mjs";
const RUNBOOK_SCRIPTS_TEST = "tests/release/runbook-scripts.test.mjs";
const DEV_CALMER_TEST = "tests/dev/calmer.test.mjs";

const VERSIONS_TEST = "tests/release/versions.test.mjs";
const FILES_TEST = "tests/release/package-files.test.mjs";
const PROBLEMS_TEST = "tests/release/problems.test.mjs";
const INTEGRITY_TEST = "tests/release/integrity-list.test.mjs";
const LIMITS_TEST = "tests/release/limits.test.mjs";
const RUNBOOK_TEST = "tests/release/runbook.test.mjs";
const PATHS_TEST = "tests/release/paths.test.mjs";
const DOCS_PIN_TEST = "tests/release/docs-pin.test.mjs";

const swap = (file, find, replace) => ({ file, find, replace });
const killer = (file, test) => ({ file, test });

const CODEX_VERSION = killer(VERSIONS_TEST, "a version in plugins/calmer/.codex-plugin/plugin.json that differs from package.json is named");
const CATALOG_VERSION = killer(VERSIONS_TEST, "a catalog entry with a version key is refused");
const CATALOG_REF = killer(VERSIONS_TEST, "the Claude catalog must pin the plugin to the tag of the package version");
const EMPTY_SECTION = killer(FILES_TEST, "an empty changelog section is refused even when the next section has text");
const RECORD_NEEDS_LIST = killer(INTEGRITY_TEST, "a committed release record needs the integrity list too");
const README_LIMITS = killer(LIMITS_TEST, "the README states every limit of the release");
const SPLIT_FRAGMENTS = killer(LIMITS_TEST, "fragments that sit in different lines do not make one limit");
const SEVENTEEN_ITEMS = killer(RUNBOOK_TEST, "a definition of done with 17 items is refused");
const SCHEDULE = killer(FILES_TEST, "a workflow with a schedule trigger is refused, because the dataset refresh stays manual");
const NO_FILES_LIST = killer(FILES_TEST, "a package.json with no files list is refused");
const TESTS_FOLDER = killer(FILES_TEST, "a files list that names tests is refused");
const NO_REPOSITORY = killer(FILES_TEST, "a package.json with no repository is named");
const NO_LICENSE = killer(FILES_TEST, "a package.json with no license is named");
const NO_HOMEPAGE = killer(FILES_TEST, "a package.json with no homepage is named");
const NO_BUGS = killer(FILES_TEST, "a package.json with no bugs is named");
const OLD_REPOSITORY = killer(FILES_TEST, "a repository url that names the old repository is refused, because provenance binds to the repository name");
const CHECK_NAMES = killer(PROBLEMS_TEST, "each release check has its own name");
const METADATA_NAMED = killer(PROBLEMS_TEST, "a package.json with no repository is printed with the name of its check");
const HOOK_SCRIPT = killer(PATHS_TEST, "a hook command that runs a script the plugin lacks is named");
const OMP_EXTENSION = killer(PATHS_TEST, "an OMP extension file that does not exist is named");
const EMPTY_HOOKS = killer(PATHS_TEST, "a hook file with no command that runs a plugin file is refused");
const PIN_SOURCE = killer(DOCS_PIN_TEST, "pages that show the github form for a plugin that lives in a folder are named, key by key");
const MISSING_SCRIPT = killer(RUNBOOK_SCRIPTS_TEST, "a script that the runbook runs and package.json lacks is named once");
const COLON_NAME = killer(RUNBOOK_SCRIPTS_TEST, "a script name with a colon is read whole");
const DEV_ARGUMENTS = killer(DEV_CALMER_TEST, "dev:calmer runs the calmer entry of this repository with every argument and returns its exit code");
const DEV_TERMINAL = killer(DEV_CALMER_TEST, "dev:calmer hands the terminal, the working directory and the environment to the child");
const DEV_SIGNAL = killer(DEV_CALMER_TEST, "a child that a signal ended fails with exit 1 and names the signal");
const PIN_REF = killer(DOCS_PIN_TEST, "a page that shows another tag than the catalog is named");

export const rows = [
  { id: "m250-the-codex-manifest-version-is-not-compared", mutant: "M250", defect: "the version check no longer compares the version of the Codex manifest with the package version", killedBy: [CODEX_VERSION], edits: [swap(VERSIONS, ", `${PLUGIN_DIR}/.codex-plugin/plugin.json`];", "];")] },
  { id: "m251-a-catalog-entry-may-carry-a-version", mutant: "M251", defect: "the catalog check lets a plugin entry carry a version next to the version of the plugin manifest", killedBy: [CATALOG_VERSION], edits: [swap(VERSIONS, 'if (Object.hasOwn(entry, "version")) found.push(', "if (false) found.push(")] },
  { id: "m252-the-catalog-ref-may-differ-from-the-tag", mutant: "M252", defect: "the check of the Claude catalog accepts a ref that is not the tag of the package version", killedBy: [CATALOG_REF], edits: [swap(VERSIONS, "ref: `v${version}` };", "ref: source?.ref };")] },
  { id: "m253-an-empty-changelog-section-passes", mutant: "M253", defect: "the changelog check accepts a section of the package version that has no text", killedBy: [EMPTY_SECTION], edits: [swap(CHANGELOG, 'return body.some((line) => line.trim() !== "") ? [] :', "return true ? [] :")] },
  { id: "m254-a-committed-record-needs-no-integrity-list", mutant: "M254", defect: "the integrity check accepts a committed release record with no integrity list", killedBy: [RECORD_NEEDS_LIST], edits: [swap(INTEGRITY, "if (!existsSync(join(root, LIST)) && !existsSync(join(root, RECORD))) return [];", "if (!existsSync(join(root, LIST))) return [];")] },
  { id: "m255-the-readme-drops-the-pull-request-rule-limit", mutant: "M255", defect: "the README no longer says that a pull request rule does not stop an agent whose token may merge", killedBy: [README_LIMITS], edits: [swap(README, "A pull request rule on your default branch does not stop an agent whose token may merge", "A pull request rule on your default branch helps")] },
  { id: "m255-one-fragment-of-a-limit-is-enough", mutant: "M255", defect: "the limit check accepts a README line that holds only one fragment of a limit", killedBy: [SPLIT_FRAGMENTS], edits: [swap(LIMITS, "lines.some((line) => fragments.every((fragment) => line.includes(fragment)))", "lines.some((line) => fragments.some((fragment) => line.includes(fragment)))")] },
  { id: "m256-the-definition-of-done-may-have-17-items", mutant: "M256", defect: "the runbook check expects 17 items in the definition of done and not 18", killedBy: [SEVENTEEN_ITEMS], edits: [swap(DONE, '{ heading: "## Definition of done", count: 18 }', '{ heading: "## Definition of done", count: 17 }')] },
  { id: "m257-a-scheduled-workflow-is-accepted", mutant: "M257", defect: "the not-shipped check accepts a workflow with a schedule trigger, which would open the dataset refresh on a timer", killedBy: [SCHEDULE], edits: [swap(SHIPPED, 'return SCHEDULE.test(readText(root, path) ?? "") ? [', "return false ? [")] },
  { id: "m259-a-missing-hook-script-passes", mutant: "M259", defect: "the path check accepts a hook command that runs a script the plugin does not hold", killedBy: [HOOK_SCRIPT], edits: [swap(PATHS, ".filter((target) => !insidePlugin(root, target))", ".filter(() => false)")] },
  { id: "m259-a-missing-omp-extension-passes", mutant: "M259", defect: "the path check accepts an OMP extension file that the plugin does not hold", killedBy: [OMP_EXTENSION], edits: [swap(PATHS, ".filter((file) => !insidePlugin(root, withoutDot(file)))", ".filter(() => false)")] },
  { id: "m259-a-hook-file-with-no-command-passes", mutant: "M259", defect: "the path check accepts a hook file in which no command runs a file of the plugin", killedBy: [EMPTY_HOOKS], edits: [swap(PATHS, "if (named.length === 0) return [", "if (false) return [")] },
  { id: "m252-the-docs-may-show-another-source-kind", mutant: "M252", defect: "the docs pin check accepts pages that show another source kind than the catalog, such as github for a plugin in a folder", killedBy: [PIN_SOURCE], edits: [swap(DOCS_PIN, ".filter((pair) => !text.includes(pair))", ".filter((pair) => !text.includes(pair) && pair.startsWith('\"ref\"'))")] },
  { id: "m252-the-docs-may-show-another-tag", mutant: "M252", defect: "the docs pin check accepts a page that shows another tag than the ref of the catalog", killedBy: [PIN_REF], edits: [swap(DOCS_PIN, "Object.entries(source).map(", "Object.entries(source).filter(([key]) => key !== 'ref').map(")] },
  { id: "m650-a-package-without-a-repository-passes", mutant: "M650", defect: "the metadata check does not require the repository field, so npm publishes without provenance and fails with a 422 at the tag", killedBy: [NO_REPOSITORY], edits: [swap(SCRIPTS, '  ["repository", { type: "git", url: `git+${REPO_URL}` }],\n', "")] },
  { id: "m650-a-package-without-a-license-passes", mutant: "M650", defect: "the metadata check does not require the license field of the package", killedBy: [NO_LICENSE], edits: [swap(SCRIPTS, '  ["license", "MIT"],\n', "")] },
  { id: "m650-a-package-without-a-homepage-passes", mutant: "M650", defect: "the metadata check does not require the homepage field of the package", killedBy: [NO_HOMEPAGE], edits: [swap(SCRIPTS, '  ["homepage", HOMEPAGE],\n', "")] },
  { id: "m650-a-package-without-a-bugs-url-passes", mutant: "M650", defect: "the metadata check does not require the bugs url of the package", killedBy: [NO_BUGS], edits: [swap(SCRIPTS, '  ["bugs", { url: `${HOMEPAGE}/issues` }],\n', "")] },
  { id: "m650-a-repository-of-the-old-name-passes", mutant: "M650", defect: "the metadata check accepts any repository value, so a url that names the old repository passes and npm provenance binds to the wrong name", killedBy: [OLD_REPOSITORY], edits: [swap(SCRIPTS, "!isDeepStrictEqual(read.value?.[field], wanted)", "read.value?.[field] === undefined")] },
  { id: "m650-the-metadata-check-is-never-run", mutant: "M650", defect: "the metadata check is left out of the list of release checks, so validate release never runs it", killedBy: [CHECK_NAMES, METADATA_NAMED], edits: [swap(PROBLEMS, '  { name: "package metadata", run: packageMetadataProblems },\n', "")] },
  { id: "m258-a-package-without-a-files-list-passes", mutant: "M258", defect: "the files check accepts a package.json with no files list, so npm would pack the tests, the evals and the fixtures", killedBy: [NO_FILES_LIST], edits: [swap(SCRIPTS, 'return ["package.json has no files list, so npm would pack tests, evals and fixtures"];', "return [];")] },
  { id: "m258-the-tests-folder-may-be-packed", mutant: "M258", defect: "the files check lets the tests folder into the files list of the package", killedBy: [TESTS_FOLDER], edits: [swap(SCRIPTS, 'const NEVER_SHIPPED = ["tests", "evals", "e2e", "docs", "openspec", ".github"];', 'const NEVER_SHIPPED = ["evals", "e2e", "docs", "openspec", ".github"];')] },
  { id: "m530-a-missing-runbook-script-passes", mutant: "M530", defect: "the runbook script check accepts an npm script that package.json does not hold, such as dev:calmer or check:matrix", killedBy: [MISSING_SCRIPT], edits: [swap(RUNBOOK_SCRIPTS, ".filter((name) => !Object.hasOwn(scripts, name))", ".filter((name) => false)")] },
  { id: "m530-a-colon-ends-the-script-name", mutant: "M530", defect: "the runbook script check reads dev:calmer as dev, so it misses a script whose name has a colon", killedBy: [COLON_NAME], edits: [swap(RUNBOOK_SCRIPTS, "/\\bnpm run ([\\w:-]+)/g", "/\\bnpm run (\\w+)/g")] },
  { id: "m531-dev-calmer-drops-the-arguments", mutant: "M531", defect: "dev:calmer starts calmer without the arguments of the owner, so config move and init run as a bare calmer", killedBy: [DEV_ARGUMENTS], edits: [swap(DEV_CALMER, "[ENTRY, ...argv]", "[ENTRY]")] },
  { id: "m531-dev-calmer-runs-without-the-terminal", mutant: "M531", defect: "dev:calmer pipes the output of calmer, so the owner sees no preview and no prompt", killedBy: [DEV_TERMINAL], edits: [swap(DEV_CALMER, 'stdio: "inherit"', 'stdio: "pipe"')] },
  { id: "m531-a-signal-passes-as-success", mutant: "M531", defect: "dev:calmer returns a null exit code when a signal ended calmer, which the shell reads as success", killedBy: [DEV_SIGNAL], edits: [swap(DEV_CALMER, "if (result.status === null)", "if (false)")] },
  { id: "m1619-the-runbook-archives-after-the-checks", mutant: "M1619", defect: "the runbook puts the archive and the integrity list after the checks again, so the record covers a tree that the archive and the integrity list then change", killedBy: [killer("tests/release/runbook-order.test.mjs", "R3-SU-2: every step that changes the release tree comes before the step that checks it and writes the record")], edits: [swap("docs/dev/release.md", "## 3. Archive the changes and write the integrity list", "## 5. Archive the changes and write the integrity list")] },
  { id: "m1620-the-runbook-forgets-why-the-archive-comes-first", mutant: "M1620", defect: "the runbook no longer says that the archive and the integrity list change the fingerprint, so a maintainer may move them behind the checks", killedBy: [killer("tests/release/runbook-order.test.mjs", "R3-SU-2: the step that writes the record says that the archive and the integrity list change the fingerprint and that only the record is left out")], edits: [swap("docs/dev/release.md", "so both change the fingerprint of the tree. This is why they come before the checks.", "so they come at the end.")] },
  { id: "m1621-the-runbook-lets-a-fix-skip-the-rerun", mutant: "M1621", defect: "the runbook no longer sends a fix after a failed check back to the steps that change the tree, so a record can cover a tree that the fix changed", killedBy: [killer("tests/release/runbook-order.test.mjs", "R3-SU-2: the step that writes the record says that the archive and the integrity list change the fingerprint and that only the record is left out")], edits: [swap("docs/dev/release.md", "go back to step 1, 2 or 3 as the fix needs, and run every check again", "carry on")] },
  { id: "m3060-the-readme-drops-what-calmer-holds-in-front-of-a-commit-from-the-release-limit", mutant: "M3060", defect: "the README does not say that git -c, GIT_CONFIG_COUNT, EDITOR= and VISUAL= are held in front of a commit, so the release limit of the git leading words passes for a README that leaves out what Calmer holds, although RV-1262 states it", killedBy: [README_LIMITS], edits: [swap(README, "; Calmer holds git -c, GIT_CONFIG_COUNT, EDITOR= and VISUAL= in front of a commit, a git alias, git submodule foreach, git mergetool and git filter-branch.", ".")] },
  { id: "m3073-the-readme-drops-the-interpreter-text-from-the-release-limit", mutant: "M3073", defect: "the README does not say that the text that a program of the interpreter table is given or reads from a file is scanned for a secret, so the release limit interpreter-text passes for a README that leaves it out, although RV-1263 states it", killedBy: [README_LIMITS], edits: [swap(README, ", the text that gh auth login --with-token reads, and the text that a program of the interpreter table is given or reads from a file (python3 -c, node -e, python3 script.py) scanned for a secret", " and the text that gh auth login --with-token reads scanned for a secret")] },
  { id: "m3074-the-readme-drops-the-bare-name-from-the-release-limit", mutant: "M3074", defect: "the README says that a folder that a program changes for itself is not followed, with no word on a bare file name and a path written in full, so the release limit folder-bare-name passes for a README that leaves out the difference, although RV-1264 states it", killedBy: [README_LIMITS], edits: [swap(README, "(env -C, git -C, make -C or npm --prefix) is not followed, so a bare file name after it, as in env -C .claude rm settings.json, is not read as a file of that folder, while a path written in full in a command that Calmer reads, as in env -C sub rm .claude/settings.json, is judged as it stands in the call;", "(make -C or npm --prefix) is not followed, and")] },
  { id: "m3075-the-readme-ends-the-startup-file-limit-with-no-other-variable", mutant: "M3075", defect: "the README ends the startup-file limit with and no other variable, so the release limit startup-files passes for a README that names no list, although RV-1265 states that the banner and doctor name no variable outside their lists", killedBy: [README_LIMITS], edits: [swap(README, ", and they name no variable outside these lists, such as BASH_ENV, NODE_OPTIONS or GIT_SSH_COMMAND", ", and no other variable")] },
  { id: "m3076-the-readme-says-codex-skips-an-untrusted-hook-without-a-message-in-the-release-limit", mutant: "M3076", defect: "the README says that Codex skips a hook that has no trust record without a message, so the release limit codex-untrusted-hook passes for a README that leaves out /hooks and the warning at startup, although RV-1266 states them", killedBy: [README_LIMITS], edits: [swap(README, "until you trust it in /hooks: the interactive CLI prints a warning at startup that tells you to open /hooks and codex exec prints none, and Codex fails open", "without a message, and Codex fails open")] },
  { id: "m3077-the-readme-says-some-codex-tools-run-no-hook-in-the-release-limit", mutant: "M3077", defect: "the README says that some Codex tools run no hook with no word on which, so the release limit codex-no-hook-tools passes for a README that names no hosted tool and no write_stdin input, although RV-1267 states them", killedBy: [README_LIMITS], edits: [swap(README, "Codex runs no hook for a hosted tool such as web search, for a direct call that an MCP App makes or for the input that write_stdin sends to a session that is already running, and the hook does not see the `workdir` of a shell call, so a relative path in that call is read against the session folder.", "Some Codex tools run no hook, and the hook does not see the `workdir` of a shell call.")] },
  { id: "m3078-the-readme-drops-that-calmer-hides-no-codex-result-in-the-release-limit", mutant: "M3078", defect: "the README does not say that Calmer sends no other reply that hides a Codex result, so the release limit codex-unmasked passes for a README that leaves the clause out, although RV-1268 states it", killedBy: [README_LIMITS], edits: [swap(README, " and Calmer sends no other reply that hides one, so", ", so")] },
];
