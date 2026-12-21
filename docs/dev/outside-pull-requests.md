# Outside pull requests

How a maintainer handles a pull request that comes from a fork, whether `calmer contribute` opened it or a person did by hand.

## What the repository sets up

- Pull request creation is open to everyone, and forking is on. If spam comes, the brakes are: limit creation to collaborators, and cap the number of open pull requests.
- Private vulnerability reporting is on, and [SECURITY.md](../../SECURITY.md) points to it. The issue chooser also points there.
- No CI runs on a pull request, so there is nothing to approve. Nothing from a fork gets a secret.
- The template of the pull request and the bug form are in `.github/`. A text that Calmer posts follows the same sections.

## Read it first

1. Open the pull request and read the whole diff before you run anything. Read the diff of a first-time author and the diff of any sensitive path with extra care: the locks, the hooks, the launcher, the guard assets, the client data and the code that checks outgoing text.
2. The record in the text is the contributor's own. It is information, and it is never trusted for the merge.
3. Check that the text names the evidence in its three kinds, has the line that says an AI helped, and has no private string. A draft with a "Not run here" line is expected when a step could not run on the contributor's machine.

## Check it with your own record

```sh
git fetch origin pull/N/head
git worktree add ../outside-N FETCH_HEAD
cd ../outside-N
npm test && npm run check
```

Run these in a plain worktree and never in your primary checkout. Read the changes to `package.json` and to `tests/tools/` before you run anything, because a pull request can change what the check runs. `npm run check` writes your record for the head.

## Merge

- Run `npm run merge -- N` from a checkout of the base branch. It needs your own record for the head.
- A pull request from a fork always exits 4: the owner merges it. A pull request that edits the owner-merge list in `openspec/ownership/_lists.json` exits 4 as well. The list holds the lock code, the hook code, the client data, the launcher, and the contribute core and assets, which are controls on outgoing text.
- An outside pull request is not checked by the `prefix` guard, because no change names its branch. The owner-merge list carries that safety.
- The record guards against mistakes, not deliberate forging: `npm run merge` recomputes the digest of the gate files and compares it with the one in the record, but a person who computes the fingerprint and the digest can write a record. `GATE_ACCOUNT_HOME` chooses where records are read, so do not set it for a merge. `git push --no-verify` skips the pre-push hook. [What the gate cannot stop](openspec.md#what-the-gate-cannot-stop) lists the rest.
- After the merge, archive the OpenSpec change of the contribution with `npm run openspec -- archive ID`. The contributor does not archive.

## When you decline

Close it with a short, kind reason. `calmer contribute` stops when a pull request is closed: it does not reopen it, reply, or offer it again, and it leaves the working folder, which `calmer cleanup` keeps because the work was not merged.

## The owner steps

- Enable private vulnerability reporting on the Calmer repository.
- Keep pull request creation open and forking on.
- For the live proof of the flow, use a public throwaway upstream and a second GitHub account. Without them, the proof is recorded as not run, with the reason, and it is never counted as green.
