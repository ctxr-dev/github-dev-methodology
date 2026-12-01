export const STATUS_COPY = Object.freeze({
  quiet: "nothing needs anyone. No work is open, no agent has claimed work and no extra folder exists.",
  hints: Object.freeze({
    needs_you: "These wait for your decision or your action.",
    waiting: "These wait for checks to finish or for a reviewer.",
    holds_lease: "An agent has claimed this work, which Calmer calls a lease, and is working on it.",
    done: "These are merged or closed. You can remove their folders with calmer cleanup.",
    foreign: "These are extra working folders of this repository, called worktrees, that Calmer did not start.",
  }),
  agentWorking: "An agent is working on this and no pull request is open yet.",
  pullRequestUnread: "Its pull request could not be read just now.",
  foreignFolder: "Calmer did not start this folder and does not manage it.",
  foreignBranch: "On branch {branch}.",
  unknownReviewer: "a reviewer",
  pullRequest: "pull request {number}",
});
