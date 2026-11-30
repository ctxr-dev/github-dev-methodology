## Shape

`calmer doctor [--json]` prints one line per healthy area and a table only for a failing or warning row; `doctor --all` prints everything. It has no `--online` mode. Each slice owns a `doctor-checks/<slice>.mjs` file that the command finds by name; this change owns the checks of the hook layer and the clients. GitHub sections are skipped when the profile has no GitHub. Every line follows the plain-language rule.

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
- Codex: the rules apply in every project; merge rules block raw `gh pr merge` in all repos; the path in the rules must equal the running plugin root; locks are labelled best-effort until a hook fires and the canary is green. A red Codex canary says that Codex skips a hook with no trust record without a message (`codex exec` included), that an update needs a new trust, and tells the owner to trust the hooks in `/hooks`; `--dangerously-bypass-hook-trust` is never offered. No result is masked on Codex, and a failed call is not masked on Claude or Codex.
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
