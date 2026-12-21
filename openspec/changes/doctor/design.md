## Shape

`calmer doctor [--all] [--accept-rules] [--json]` prints one line per healthy area and a table only for a failing or warning row; `doctor --all` prints everything. `--accept-rules` is the only way to tell a check that the user said yes to replacing a stored record of a rule source: the command line parser turns it into `ports.acceptRules`, which a context value cannot set. It has no `--online` mode. Each slice owns a `doctor-checks/<slice>.mjs` file that the command finds by name; this change owns the checks of the hook layer and the clients. GitHub sections are skipped when the profile has no GitHub. Every line follows the plain-language rule.

## Discovery

`calmer doctor` finds its checks by file name. `core/doctor/discover.mjs` lists `core/doctor-checks/*.mjs`, sorts the names and imports each file; there is no list to edit, so a change adds its lines by adding one file named after the change. This is the contract that `change-host` (the governance lines) and `reviewers-watch` (the reviewer id lines) code against.

A check file exports:

- `doctorChecks(ports)`, sync or async. It returns one line, a list of lines, or nothing. A line is `{ id, level, message, details? }`: `id` and `message` are non-empty strings; `level` is exactly `ok`, `warn` or `fail` (the frozen `--json` contract, so information that is not a problem is an `ok` line); `details` is an optional list of strings that only `doctor --all` prints. A line with another shape, a thrown error or a file that does not load becomes one red line that names the file, and the other files still run.
- `doctorNeeds` (optional): a list of names that `ports.requires(names)` understands (`change-host`, `work-items` or a client id; this is the `ctx.requires` of `bootstrap.mjs`). While it answers inactive the check is skipped: a plain run prints nothing for it and `doctor --all` prints `Skipped <file>: <reason>`. This is how the GitHub areas are skipped when the profile has no GitHub. A check that needs none of these exports no `doctorNeeds`.

`ports` is the command context plus the machine facts, each one read only when a check asks for it: `home` (the home that the sentinel names, or `null`), `account`, `env`, `cwd`, `now`, `all`, `isTerminal`, `exec`, `atomic`, `registry`, `identity`, `repoRoot`, `layersRead`, `clients` (a map of client id to `ClientAdapter`), `client` (the running client or `null`), `ancestor`, `requires`, `resolution`, `scriptPath`, `pluginRoot`, `assetsDir`, `read` and `exists`. A check builds no exec and no home of its own, and writes nothing unless its own spec says so. Tests give a `ports` object with only the fields the check reads.

Every check file exports `doctorChecks`; a file that does not is one red line that names it. The temporary bridge `core/doctor/legacy.mjs`, which adapted the twelve files that were merged before this contract (`authorityCheck`, `secretsCheck` and so on), is gone: each owner moved its adapter into its own file, and `init-harness` drops the `init-home` and `init-records` lines itself, because `doctor` produces them from the real records.

## Reads and writes

`doctor` reads the stamp files (`hook-pre`, `hook-doctor`, `hook-post`), `state/hook-failed.<client>`, `state/deny-proved.<client>` and `state/deny-ignored.<client>`, the records `state/node-path`, `state/tool-paths` and `state/git-config-files`, the sentinel, the switch file, the plugin folder that the running `calmer.mjs` is in and `integrity.json`. It writes a missing record only from a terminal, when `clientAncestor()` finds no client above it, and never replaces one. It never writes the sentinel and never edits a client's configuration; it prints the exact snippet instead.

## The canary

- PreToolUse: inside a client on a configured machine, the newer of `pre` and the doctor stamp is younger than 60 s. A plain terminal reads "not checked"; an unconfigured machine reads "not configured".
- Result hook: red when `pre` is more than 10 minutes newer than the newest `post`. `doctor`'s own call writes the doctor stamp and never `pre`, so a pause cannot turn the check red.
- Last failure: `state/hook-failed.<client>` within 48 hours prints "The hook failed; the last failure was <time>" and the limit of a hung node.

## Records

- Red when `state/node-path` differs from the `realpath` of the node on PATH, and when a `git`, `gh` or PATH-derived `ps` entry differs from what PATH finds.
- `ps`: yellow while the record is neither `/bin/ps` nor `/usr/bin/ps` (the first record took the PATH `ps`); yellow with another line when the record is one of them and PATH finds a different `ps`; red with an install line when no `ps` exists. Red when the account has no entry in the account database.

## Clients and Codex

- Yellow "locks untested on <client> <version>" above `testedUpTo`; red only for a failed canary or a version below the minimum; loud warning below a floor; red "locks not enforced" for `denyForm` `none`.
- Codex: the rules apply in every project; merge rules block raw `gh pr merge` in all repos; the path in the rules must equal the running plugin root; locks are labelled best-effort until a hook fires and the canary is green. A red Codex canary says that Codex skips a hook with no trust record until the owner trusts it in `/hooks` (the interactive CLI prints a warning at startup, `codex exec` prints none, and Codex fails open on a hook error), that an update needs a new trust, and tells the owner to trust the hooks in `/hooks`; `--dangerously-bypass-hook-trust` is never offered. No result is masked on Codex, and a failed call is not masked on Claude or Codex.
- Yellow on a Codex tool list that differs from `clients.json`; a warning for a dropped PATH entry.
- Stated limits: the OMP `eval` cell and later-extension limits, a hook-off switch in a file or managed policy (also an OMP project `extensions` list or `disabledExtensions`), the quiet-machine timing budgets and the unmasked on-disk copy of a large result.

## Other lines

- Sentinel: red when the default home holds settings and the sentinel is missing; the vanished state is information only, with whether `doctor` ran in a terminal.
- Switch and authority: an active switch with its end time; one line with the effective authority of every locked action, any `allow` marked; a non-default home and client home variables.
- Launch environment: the known hook switches of `hook-switches.json` and the git environment deny list; `XDG_CONFIG_HOME` whenever set; never `HOME`.
- Secrets: pattern data age (warn over 120 days, deny nothing), the `secrets` switch, the allowed entries.
- Token: the class from the prefix of `gh auth token`, in memory, never the token; classic and login tokens warn.
- Plugin files: `integrity.json` against the plugin folder, red with the path for a change, "not checked" for a development checkout; on OMP the proof of the pin. A tripwire, not integrity protection.
- Deny proof: yellow for a client version with no proof; red while a deny-ignored stamp exists.
- Not covered while the hook is broken: the rows with no verb-and-subcommand pair and the run-time part of the protected set.

## What this change adds beyond its own checks file

- `core/doctor-checks/doctor.mjs` is this change's own checks file. It composes the lines of `core/doctor/*.mjs`: hooks (launcher, stamps, result hook, failures), clients (floors, `testedUpTo`, `denyForm`), records (node, git, gh, ps against the PATH), sentinel and switches, launch environment, token class, Codex rules, plugin files against `integrity.json`, deny proof, dropped PATH entries, other `PostToolUse` hooks, the stated limits and, in the Calmer repository only, the no-barrier line.
- The calmer-home facts come from `ports`, built by `core/doctor/ports.mjs` from the command context (`ctx.clients`, `ctx.env`, `ctx.cwd`, optional `ctx.account`, `ctx.exec`) and from the machine only when a check reads them.
- The config line (`core/doctor/config-lines.mjs`) is red when `ports.layersRead.error` is set, that is, when a settings file breaks its schema. It carries the text of the error, which names the file and the key, and the next step (approved copy item RV-248). It is red because every command that needs the settings stops on the same error, so a green doctor would say the opposite of what the next command does. It shows nothing when the settings read fine or when no home is configured.
- `doctor` writes the records of node, git, gh and ps only from a terminal with no client above it, through the `recordTools` function that `init` uses; it writes nothing else, no sentinel and no client file. It has no `--fix`.
- The no-barrier line (copy item 63) is computed by `noBarrierReason({ wave0, login })`. `doctor` reads the recorded wave-0 result from `tests/fixtures/live/token/ruleset-undo.json` (`rulesetDelete` and `deploymentApproval`, each `allowed`, `refused` or `unreadable`) and makes the second token read itself, with the default folder (`GH_CONFIG_DIR`, `GH_TOKEN`, `GITHUB_TOKEN` and `XDG_CONFIG_HOME` unset). Every no-barrier line is yellow, because the owner keeps an admin login in the default folder for other projects (D746). A login found by that read adds the stated limit to the line, the same sentence that `bootstrap:check` prints: an agent that unsets `GH_CONFIG_DIR` or reads the keychain reaches whatever login is there (approved copy item RV-247). A recorded result alone is yellow without that sentence. A missing record shows no line from that source. The wave-0 record needs the live sandbox and the agent token, so the file does not exist yet; the owner of wave 0 writes it in this shape.

## Limits of this change

- The tool-list drift line (Codex tool list against the `tools` list that the caller of `driftCheck` passes) needs the list that Codex really runs. No code in Calmer reads it and nothing supplies `ports.tools` in production; the contract rows live in one file per surface (`assets/contracts/codex.json`, D191, D849), and there is no `assets/contracts/clients.json`. It stays open in `tasks.md` as a live step. The "results of an unknown shape" line is done (`assets/data/secrets/copy.json`, `core/doctor-checks/secrets-controls.mjs`).
- The OMP "tracking a branch" line (D449) is not implemented: OMP records no ref and no sha in its registries (wave-0 item 13). It stays open in `tasks.md`, first as a live measure of the form of the catalog clone head, then as code.
- `doctor` does not compare an installed commit sha with the tag's commit (D917). The pin is proved from the per-file hashes of `integrity.json` (D462); `integrity.json` holds hashes and no commit, `doctor` does not fetch, and a client that records no sha cannot be asked.
- The approved copy items D4 and D5 say that `doctor` "noted that you know". The vanished-state spec says that `doctor` writes nothing and is information only, so the text here keeps their wording without the claim that something was noted.
