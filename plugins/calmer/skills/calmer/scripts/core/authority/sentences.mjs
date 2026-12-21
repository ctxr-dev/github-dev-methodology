const GIT_GLOBAL = "this git call starts with an option, an environment variable such as GIT_CONFIG_COUNT, GIT_DIR or HOME, or an option of env, that changes what git does before the command starts. Only -C <dir>, --no-pager (-P) and --no-optional-locks may come first. Take out any other option or variable and send the call again.";
const GIT_ENV_WORD = "an export of a variable such as GIT_CONFIG_COUNT, GIT_DIR or HOME can stay in a shell and change what a later git call reads, and the same variable in front of git or an option of env changes it too. For a test run, put the variable in front of the program in one call, such as HOME=/tmp/x npm test.";

export const DENY_SENTENCES = Object.freeze({
  "force-push": "this would overwrite sent history on GitHub by force, however it is written: a force option, a shortened force option such as --force-w, a plus sign before the branch name, or a setting on the command line that adds a plus sign. Other people's work can be lost, and it cannot be undone.",
  "skip-checks": "this would skip the checks git runs before a commit or a push, however it is written: the no-verify option or a shortened form such as --no-veri, the short -n on a commit, a different folder for those checks on the command line, or HUSKY=0 or SKIP=... in front of the command.",
  "empty-commit": "an empty commit has no changes. It is often used to restart automatic checks, which uses shared test time and hides why they failed.",
  "git-option": GIT_GLOBAL,
  "git-env-word": GIT_ENV_WORD,
  "plain-push": "run a plain git push: a push with its own git settings cannot be checked.",
  "review-approve": "approving or dismissing a review says that a person has checked the work, and an agent is not that person.",
  "comment-edit": "this would change or delete a comment that is already on GitHub. Others may have read it, and the record of the discussion would change.",
  barrier: "Calmer does not let an agent approve a deployment or remove or switch off a ruleset or a branch protection. Do it yourself in the GitHub settings in your browser.",
  "api-unreadable": "Calmer cannot read the text that decides what this gh api call does (it is built by the shell, read from standard input, or in a file that is missing or over 1 MB), and one reading of it would approve a review, edit a comment or switch off a ruleset. Write it out in the command or in a small file.",
  "always-deny": "Calmer never makes this write for you. It is one of the writes that only a person makes: it changes a review, a comment, a deployment or a rule that guards the repository. Do it yourself in the GitHub settings in your browser.",
  "calmer-word": "this call sets CALMER_GUARD, CALMER_SECRETS or CALMER_HOME for one command. Calmer takes no setting from these variables, so the call only looks like a switch. Take the variable out and send the call again. To switch a check off for a while, type calmer config guard off or calmer secrets off yourself.",
  "secrets-allow": "only a person can allow a value that Calmer blocked. The command is calmer secrets allow <id>, with the id from the block message.",
  "deny-canary": "calmer probe exists only to be denied, so this denial is as designed and shows that the hook works. If the probe ever runs, this client no longer obeys the hook.",
});

export const ASK_SENTENCES = Object.freeze({
  "policy-files": "Open the git configuration in an editor? The editor can write any key, including the ones that switch git's checks off. Continue?",
  "client-lifecycle": "Change which plugins or extensions a client has? Removing or switching off the Calmer plugin removes its checks, and an install or an update replaces the files that hold them. Continue?",
  "nested-client": "Start a client with its hooks off, moved or answering by itself? That client would run without Calmer's checks. Continue?",
  "launch-environment": "this command sets or removes a variable that every program started later will see, and a variable can switch Calmer's guards off. Answer yes only if you mean to do it.",
  "hook-variable": "this git command starts with a variable that Calmer does not know, and some variables (such as LEFTHOOK or OVERCOMMIT_DISABLE) turn git hooks off. Take the variable out, or answer yes only if you set it on purpose.",
  "worktree-removal": "Remove a working copy that an agent may still use? Work that is not saved elsewhere would be lost. Continue?",
  "remote-refs": "Change which commits Calmer treats as already on the remote? The secret check before a push would skip them. Continue?",
  "thread-resolve": "The agent wants to mark a review thread as resolved by itself. The review command shows you every reply first and is the normal way. Allow only this one?",
  "outside-code": "outside code runs only through check:outside: run `npm run check:outside -- <pr>`",
});

export const ASK_ACTIONS = Object.freeze({
  "policy-files": "open the git configuration in an editor",
  "client-lifecycle": "change which plugins or extensions a client has",
  "nested-client": "start a client with its hooks off, moved or answering by itself",
  "launch-environment": "set or remove a variable for every program that starts later",
  "hook-variable": "run git with a variable that Calmer does not know",
  "worktree-removal": "remove a working copy that an agent may still use",
  "remote-refs": "change which commits Calmer treats as already on the remote",
  "thread-resolve": "mark a review thread as resolved by itself",
  "outside-code": "bring in outside code",
});
