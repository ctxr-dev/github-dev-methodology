# Install Calmer on OMP

This page has the full steps for OMP. The [README](../../README.md) has the short version, the limits of Calmer's locks and the table of what Calmer writes.

## Install

Install Calmer from the GitHub tag `v2.0.0`, so that the plugin and the npm package run the same code.

```bash
omp plugin marketplace add https://raw.githubusercontent.com/ctxr-dev/calmer/v2.0.0/.claude-plugin/marketplace.json
omp plugin install calmer@calmer
```

For the command line, install the npm package with `npm i -g @ctxr/calmer`, or run it without an install with `npx @ctxr/calmer`. In this manual, `calmer` means that command.

Add the marketplace first, then install the plugin. The address of the catalog names the tag, and the catalog at that tag pins the plugin to the same tag with the object form `{"source": "git-subdir", "url": "https://github.com/ctxr-dev/calmer.git", "path": "plugins/calmer", "ref": "v2.0.0"}`, so OMP installs the tag and not `main`.

An install without `marketplace add` falls back to the npm registry, which is not the tagged GitHub source. Restart your OMP session after the install.

## Check that it works

Ask your agent to run `calmer doctor` and show the output verbatim. Read the output yourself: do not rely on a summary from the agent.

## Set up Calmer

Run `calmer init` in your own terminal, outside OMP. In the terminal it sets up your Calmer home and the folder for your working copies, and it asks for your yes where it needs one. Your agent then asks the settings questions in OMP, and Calmer saves your answers in three places. It reads them in this order:

1. Your defaults. They apply to all your work, in every organization and project.
2. Your organization. They apply to every project of one GitHub organization or account.
3. Your project. They apply to one repository only.

Question Q2.3 asks whether Calmer may add issue templates to your repositories. If you answer no, Calmer writes no file in your repositories.

## Your Calmer home

Calmer keeps its own files in one folder, your Calmer home: `~/.calmer` unless you chose another folder. This is what is in it:

```text
~/.calmer/
├── config.json         your own defaults, the first place
├── profiles/           profiles that you named yourself
├── orgs/               the settings of an organization, the second place
├── repos/              the settings of a project, the third place
├── clones/             the managed clone of the Calmer project, only after your yes to contribute start
├── contrib/            the bundle, record and proof of each contribution, only after your yes to contribute start
├── leases/             which agent holds which task
├── worktrees/          the separate working copy of each task, only while no other folder is recorded
├── state/              switch.json, tool-paths, node-path
├── drift/              reports about tools that Calmer relies on
├── previews/           saved previews that wait for your yes
├── secrets.key         the key behind Calmer's secret records
└── secrets-allow.json  the secrets that you chose to allow
```

Your working copies are kept in another folder, one that a file manager shows. `calmer init` asks where, suggests `~/Calmer/worktrees`, and saves the folder as `worktrees.root` in `config.json`. No agent can change that value. A Calmer home from before this choice keeps its working copies in `~/.calmer/worktrees`, and Calmer never moves them.

Keep your Calmer home folder (`~/.calmer`, or the folder that you gave to `calmer init` in `CALMER_HOME`) on a local disk. Calmer's locks and its request budget need file locks, and NFS and cloud-synced folders do not promise that they work.

Calmer needs the `ps` program and an account with an entry in the account database and a home folder. `calmer doctor` checks both.

## The two switches

You can switch Calmer's locks and its secret checks off for a short time. You type both commands in your own terminal, because Calmer refuses them when Claude Code, Codex or OMP runs them.

- `calmer config guard off` switches the locks off. `calmer config guard on` switches the locks and the secret checks on again.
- `calmer secrets off` switches the secret checks off. They switch on again when the time ends, or when you type `calmer config guard on`.

Each switch lasts one hour by default and 24 hours at most. Add `--for 2h` to choose another length, from 1m to 24h.

The stated limit: a program that your agent starts and that detaches itself from its own process tree can run these commands as if you had typed them, and it can run `calmer init` on a machine that is not yet set up. The checks then stay off until the end time that the banner of your session shows.

## Update

To update, remove the marketplace, add it again at the new tag, then upgrade the plugin. Replace `<new-tag>` with the tag of the release that you want:

```bash
omp plugin marketplace remove calmer
omp plugin marketplace add https://raw.githubusercontent.com/ctxr-dev/calmer/<new-tag>/.claude-plugin/marketplace.json
omp plugin upgrade calmer@calmer
```

## Uninstall

```bash
omp plugin uninstall calmer@calmer
omp plugin marketplace remove calmer
```

Run `calmer cleanup` first. It removes the worktrees that Calmer made in your repositories once their branch is merged and they hold no unsaved work, and it removes a released lease 30 days after its worktree and branch are gone. It never removes the pins under `refs/calmer/pruned`, because each pin keeps commits that were not pushed. The 30 days count from the first `calmer cleanup` preview that saw the worktree and branch gone. When Calmer pruned and pinned a branch, it keeps the last record of its lease, so the same key is not started again on that branch. Then uninstall with the commands of your client, and remove the npm package if you installed it with `npm uninstall -g @ctxr/calmer`.

Uninstalling the plugin or the npm package leaves these behind, for both install paths:

- `~/.codex/rules/calmer.rules`, the rules file that `calmer init` wrote for Codex. Delete it by hand.
- `~/.calmer`, your Calmer home, and its sentinel `~/.calmer.configured`. Delete both if you want to reset Calmer on purpose.
- `~/Calmer/worktrees`, or the folder that you chose for your working copies. Run `calmer cleanup` first, then delete the folder if you want to reset Calmer on purpose. A Calmer home that records no such folder keeps its working copies in `~/.calmer/worktrees`, and they go with the home.
- The pins under `refs/calmer/pruned` in your repositories. `calmer cleanup` never removes them. Delete one by hand with `git update-ref -d <ref>` when you no longer need its commits.
- Worktrees that `calmer cleanup` kept, because their branch is not merged or they hold unsaved work. Their leases are in `~/.calmer` and go with it.
