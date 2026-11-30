# Wave 0 fixtures: W0-G (items 8, 12, 16 and 18)

Date: 2026-11-30. Tools: git 2.56.1 (Homebrew), git 2.54.0 (Apple Git-157, reference), gh 2.104.0, Claude Code 2.1.145, Codex 0.134.0, OMP 19.3.0, OpenSpec 1.14.1, Docker 29.8.2 (OrbStack), Node v26.13.1 on the host and v22.22.3 in the pinned image. Every client and git run used a throwaway `HOME`; no GitHub or network write ran.

|Item|File|Result|
|---|---|---|
|8|`tool-versions.json`|Claude 2.1.145 meets the floor 2.1.145 and misses the recommended 2.1.300 and the 2.1.295 hook-error line; Codex 0.134.0 is below the floor 0.148 and below 0.156.1; OMP 19.3.0 meets 18.14.1; the plan sets no git or gh floor|
|12|`git-options-2.56.1.json`, `git-options-apple-2.54.0.json`|Long options of commit, push, merge, rebase, pull, branch and am from `--git-completion-helper-all` and `-h`, with the value kind of each option; every prefix of every forbidden option classified as parses, ambiguous or rejected; 5 prefixes of 1 or 2 characters that git accepts and the plan's 3-character rule misses|
|12|`git-hook-bypass.json`|Which `--no-verify` spellings skip a failing hook, per verb (merge and pull need the full word; am accepts `-n` and `--no-v`)|
|12|`git-leased-ref-writes.json`|57 forms of the leased ref-write row and its neighbours, with the effect on the refs; forms the row does not name that overwrite or delete a branch|
|12|`git-config-forms.json`|Legacy and subcommand forms of `git config`; `rename-section x core` moves keys and switches hooks off|
|12|`git-global-settings.json`|`-c core.hooksPath` and `-c remote.<name>.push=+...` act as the rows assume; the settings variables and `HOME`/`XDG_CONFIG_HOME` effects|
|12|`git-lazy-fetch.json`|`GIT_NO_LAZY_FETCH=1` makes `diff-tree -p` fail and fetch nothing in a blob-filtered clone; `GIT_TERMINAL_PROMPT=0` alone does not|
|16|`openspec-list-specs.json`|`openspec list --specs` prints id and requirement count, not the purpose; the purpose comes from `show <id> --type spec --json`|
|18|`container-check-outside.json`|Suite in the pinned container: `pids.peak` 59 and `memory.peak` up to 344,801,280 bytes at `--test-concurrency=2`; the plan's flags give a red suite (tmpfs `noexec`, no git in the image)|

Each fixture has a `surprises` list with the plan line and what differs.
