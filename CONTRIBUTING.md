# Contributing to Calmer

Thank you for wanting to help. This page says how to send a fix or an issue, and what the maintainers check.

## The easy way

If you use Calmer with an AI agent, ask the agent to send a fix back. `calmer contribute` guides it from the problem to one pull request or one issue. It works in a separate copy in the folder for your working copies, it never touches your own repositories, and it sends nothing until you have read the exact text and said yes. The user guide is [docs/contribute.md](docs/contribute.md).

## By hand

1. Search the open and closed issues first. If your problem is already there, add what is new to that issue.
2. A security problem is not an issue. Follow [SECURITY.md](SECURITY.md) and report it in private.
3. For a bug, open an issue with the bug form. Say what happened, what you expected and how to repeat it in at most five steps.
4. For a fix, fork the repository and open a pull request from your fork. Keep it to one defect or one update, at most 400 changed lines and 20 files. A larger change starts as an issue.

## How a fix is made

- Read [AGENTS.md](AGENTS.md) first. It holds the rules of this repository, and it wins over this page.
- Use Node 22.22.3 or newer. The code has no npm dependencies, uses ES modules and imports only `node:` built-ins.
- Write the failing test first, then the fix. Tests use `node:test` and never touch the network or the real GitHub.
- Write no code comments. Use clear names and small functions. No source file is longer than 300 lines.
- Write everything in English, in plain words.
- A change to behaviour goes through an OpenSpec change in `openspec/changes/`. Do not archive it: the maintainer does that after the merge.
- Make small commits in the Conventional Commits form, for example `fix(drift): print the right word`.
- Run `npm test` and `npm run check` before you push. `npm run check` writes a record of what ran.

## Set up

```sh
git clone https://github.com/YOUR-NAME/calmer.git
cd calmer
npm run bootstrap:check
npm test
```

`npm run bootstrap:check` looks at your setup and prints the command that fixes anything it finds. It never installs anything by itself. There is nothing to install with npm, because the code has no dependencies.

## Where things are

- `plugins/calmer/skills/calmer/scripts/` holds the code: `core/` for the logic, `commands/` for one file for each command, `providers/` for GitHub.
- `plugins/calmer/skills/calmer/assets/` holds the data and the texts that Calmer prints or posts.
- `tests/` holds the tests, and `openspec/` holds the specs and the changes.
- `docs/` holds the guides. Decisions are only in `docs/decisions/`.

## The text of your pull request

Use the template that GitHub shows you. The title reads `fix(area): a plain sentence`. Then say what was wrong, what you changed, the test that fails before and passes after, what you ran, and what you did not run. Write short sentences in plain words, with no emphasis and no filler. Link only to this repository.

## Your name and AI help

- Commit with your GitHub noreply address, in UTC. Do not put a private path, a private repository name or a secret in a commit, a test or the text of the pull request.
- Say when an AI helped. Keep the line `Written with AI assistance.` in the text, and add an `Assisted-by: tool:model` trailer to each commit that it helped to write.
- Do not add a `Signed-off-by` line for an agent. There is no CLA and no DCO.
- Do not add labels. The maintainers do that.

## What happens next

- No automatic checks run on a pull request here. A maintainer fetches your branch, runs `npm run check` on it in a clean worktree, and merges with `npm run merge`.
- The record from your machine is useful information. It does not replace the maintainer's own record.
- A pull request that changes the locks, the hooks or the code that checks outgoing text is merged by the owner, after a closer read.
- When changes are requested, push to the same branch. Do not force-push.
- A maintainer may close a pull request that is too large, off topic or not answered. Nobody is blamed for that.

## Questions

Open an issue and say what you tried. Please keep one question to one issue.
