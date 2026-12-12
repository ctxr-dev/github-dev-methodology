# Send a fix back to Calmer

When you hit a problem in Calmer itself, you can send a fix or an issue back to the Calmer project. Calmer guides you, and your agent does the work. You stay in control: every public step is shown to you first, and nothing is sent until you say yes.

## What it needs

- A GitHub login on github.com. A user with no login cannot send anything.
- Calmer, up to date. When your copy is older than the latest release, update it first.
- Your agent, and your answers to a few questions.

## How it starts

You start it. Ask your agent to send a fix back, or say yes when it offers to after a drift report. Calmer never starts it by itself. The offer is printed after every drift report that Calmer writes, because drift keeps no record of what it showed you earlier in the session: if you ask for the report twice, you see the offer twice, and an earlier "not now" does not hide it. Your agent does not add an offer of its own to it. A command that fails offers only the report.

## The steps

1. **Check.** Calmer reads who you are, what you may do on the Calmer project, and whether it takes pull requests and issues from outsiders. It writes nothing.
2. **Could it be a security problem?** If you say yes or you are not sure, Calmer prints the address of the private report page and a prepared text. You open the page yourself. Calmer does not file the report for you.
3. **Duplicates.** Calmer searches for the same problem. If one exists, you can follow it instead. A search that fails stops the flow.
4. **Issue or fix.** Calmer suggests a fix only if it can show a test that fails now and passes after, and the change is small. Otherwise it writes an issue only.
5. **Your own copy.** For a fix, Calmer works in a separate copy in the folder for your working copies. Your own projects stay untouched. Nothing is public yet.
6. **The fix.** The agent follows the method of the Calmer project: a failing test first, small commits, and the project's own check.
7. **The proof.** Calmer runs the changed tests on a clean copy of the project before the fix, where they must fail, and after it, where they must pass. The numbers in the text come from that record.
8. **The preview.** You see the exact title, the exact text, every commit message and the changes. Please read the changes yourself.
9. **Send.** After your yes, Calmer creates your own copy on GitHub (a fork) if it does not exist, pushes there once, and opens one pull request or one issue under your name. If a step stops half way, running it again is safe.

## What is in the text

Only things that anyone can look up: the Calmer version, your client and its version, your operating system, the versions of Node, git and gh, the failing command and at most 40 lines of its output. Calmer removes your home folder, your user name, e-mail addresses and tokens, and it refuses to send when a secret is left. The names, paths and titles of your own repositories are never in it.

The text says that an AI helped, and each commit has an `Assisted-by` trailer. Your commits use your GitHub noreply address and UTC dates.

If a step of the check could not run on your machine, the pull request is a draft with a "Not run here" line that names the steps.

## What Calmer will not do

- Send, push or open anything you have not read.
- Touch your own repositories, or write anywhere except `~/.calmer` and the folder for your working copies.
- Force-push, or change the default branch of your fork.
- Ask a maintainer to review, add labels or ask you to sign anything.
- Reopen or reply after the maintainers close it. It says so once, and then stops.

## After it is opened

Calmer watches the pull request and shows it as waiting on the maintainers. When changes are requested, your agent fixes them in the same copy, and you read the new preview before anything is pushed. A plain `git push` from that copy is denied on purpose: pushes go through `calmer contribute send --apply`.

## The commands

- `calmer contribute [--from-drift <id>] [--distinct <n>]` starts the flow, optionally from a drift report.
- Without a drift report, `--command <command> --error <first error line>` tell Calmer which command failed and what it said first, so it can look for the same problem. Calmer asks you for both when they are missing.
- `calmer contribute start [<key>]` makes the copy and the worktree. The key is `FIX-<n>` or an issue number.
- `calmer contribute send [--issue-only] --text-file <file> [<key>]` prints the preview. The text file is a small JSON file that your agent writes in plain words: for a fix it holds `area`, `summary`, `wrong` and `changed`, for an issue `summary`, `happened`, `expected` and `steps`. The key can be left out when only one contribution is started.
- `calmer contribute send --apply <id>` sends the preview with that id after your yes.

The maintainer side is in [docs/dev/outside-pull-requests.md](dev/outside-pull-requests.md). The rules for contributors who work by hand are in [CONTRIBUTING.md](../CONTRIBUTING.md).
