# Contributing back to Calmer

`calmer contribute` guides a user who hit a problem in Calmer itself to a pull request or an issue on the Calmer project. Every public step is a preview first, and nothing is pushed or opened without the user's yes.

## When to run it

- Only when the user asks, or after the user says yes to "send a fix" that follows a drift report, or when a `calmer doctor` line mentions it.
- Never start it on your own, and never offer it twice in one session in your own words. The offer that `calmer drift report` prints after every report is the command's: drift keeps no record of the session, so it prints on every report, and an earlier answer does not stop it.
- When a Calmer command fails, offer only the report, never the whole flow.
- Ask each question with the client's question tool. The words of the questions are in `assets/contribute/copy.json`: say them as they are written.

## The forms

- `calmer contribute [--from-drift <id>] [--distinct <n>]` starts from a drift report that Calmer already redacted. A report of a resolved change is refused.
- A fix that has no drift report takes the failing command and the first line of its error as `--command <command> --error <first error line>` on the same entry command. Without them Calmer asks the user for both, and searches nothing. These two flags never go with `--from-drift`.
- `calmer contribute start [<key>]` makes a local clone and a worktree. Nothing is public yet. `<key>` is `FIX-<n>` or an issue number such as `42`.
- `calmer contribute send [--issue-only] --text-file <file> [<key>]` prints a preview of the issue or the pull request from the text file. Show it exactly as printed. `<key>` names the started contribution and may be left out when only one is started.
- `calmer contribute send --apply <id>` sends the preview with that id. Run it only after the user agrees.

Only `--apply <id>` directly after `send` is accepted. Any other place of the flag is a usage error, and Calmer prints the form to write.

## The text file

The text file is one JSON object that you write from what you did, in plain words. Every value is text, the file is at most 64 KiB, and a key that is not listed here is refused.

- For a pull request: `area` and `summary` (one line each, at most 200 characters), `wrong` and `changed` (at most 1500 characters each).
- For an issue: `summary` (one line), `happened`, `expected` and `steps` (at most 1500 characters each).
- Optional for both: `assistant` (one line, the name of the AI that helped; the name of the client is used when it is left out), `command` (one line) and `output` (at most 4000 characters). `command` and `output` name the failing command and what it printed. Calmer uses them only when no failing command was recorded at the start, and it shows at most 20 lines of the output.

## The steps

1. Check first. Calmer reads who the user is, what the user may do on the Calmer project, whether pull requests and issues are open to outsiders, and whether the installed Calmer is the latest. It writes nothing. A user who can write to the project needs no fork: use `calmer work` there. An older Calmer must be updated first.
2. Ask the safety question: could this be a security problem? Yes or unsure means a private report only. Calmer prints the address of the private report page and the prepared text. Open the page for the user and never file the report through the API, because the user would not see the write first.
3. Search for a duplicate. Three searches are made. Show each match to the user. A search that fails is not a clean result: stop and say so.
4. Choose an issue or a fix. A fix needs a defect or a drift update, a test that fails now and passes after (or a documentation change), at most 400 changed lines and 20 files, and a project that is open to outsiders. Everything else is an issue only, with no fork and no clone.
5. Run `calmer contribute start` after the user says yes. The clone lives under `~/.calmer` and the working copy in the folder for the user's working copies, with the Calmer project as `origin`. The user's own repositories are not touched.
6. Fix it the way the project does: read its `AGENTS.md` and `CONTRIBUTING.md`, write the failing test first, make small commits in the Conventional Commits form, and run the project's own check. Do not archive the OpenSpec change: the maintainer does that.
7. Run `calmer contribute send`. It runs the changed tests on a clean copy of the base, where they must fail, and on a clean copy of the head, where they must pass. A test that passes on the base is refused and the work becomes an issue.
8. Show the preview. Calmer checks every commit for the noreply identity, an unsigned commit, a date in UTC and an allowed trailer, and it prints the command that fixes a commit when one is wrong. Run that command in the worktree it names.
9. After the user reads it and agrees, run `calmer contribute send --apply <id>`. Calmer makes the fork only now, pushes once to it and opens one pull request or one issue. The run can be repeated safely after a crash.

## The evidence

- The text holds only the Calmer version, the client and its version, the operating system, and the versions of Node, gh and git. It also holds the drift row and the failing command with at most 40 lines of its output.
- It never holds a repository name, an issue title, a config value, a branch or a path of the user. Calmer removes the home folder, the user name, e-mail addresses and tokens, then refuses to send when a secret is left. The check for private strings covers the title, the body, the diff, the commit messages and the branch name.
- The body names three kinds of evidence: what anyone can verify, what the user's machine ran (for information only), and the maintainer's own check, which the merge needs anyway.
- When the record of the check misses a step, the pull request is a draft and the body has a line that names the steps that were not run here.
- The body carries the line that says an AI helped, and each commit carries an `Assisted-by` trailer. There is no `Signed-off-by` from an agent, no label and no CLA.

## What the locks do

- The fork, the issue and `calmer contribute send --apply <id>` always ask the user. A pull request from a fork always asks too, whatever the settings say.
- A plain `git push` from the clone or from a contribution worktree is denied, even in another clone of the same fork. The reason names `calmer contribute send --apply`. Every later push, such as a fix after a review comment, goes through the same command.
- On Codex a rule forbids `calmer contribute send --apply` as a call of its own, so the user runs it in a terminal.
- A preview that is too long for the question is shown in the terminal instead. A preview written in another home is refused.

## After it is opened

- Run `calmer pr watch <pr> --bounded 540`. `calmer status` shows the row as waiting on the maintainers.
- When changes are requested, fix them in the same worktree and run `calmer pr round <pr>`. The check for private strings runs on every reply first. Push with `calmer contribute send --apply <id>`.
- When the base moved, merge the project's default branch into the worktree. Never rebase or force-push.
- When the maintainers close it, say the closing text once and stop. Do not reopen, reply or offer it again. The folder stays, and `calmer cleanup` keeps it because the work was not merged.

## What never to do

- Never post, push, fork or open anything outside `calmer contribute send --apply <id>`.
- Never name, quote or describe the user's other repositories, their paths or their titles.
- Never turn a check off, edit a config or hook file, or run a command with a leading `CALMER_HOME=`, `CALMER_GUARD=` or `CALMER_SECRETS=` word. The hook denies it.
- Never touch the fork's default branch, ask a maintainer to review, or add a label.
- Never claim a number that the record does not hold: every count in the text comes from the record.
