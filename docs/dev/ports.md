# Ports for parallel worktrees

Parallel agents work in separate worktrees. If your project starts a dev server, two worktrees that start it on the same port collide.

The tip:

- Give each worktree different dev-server ports.
- Set them with something that your project already reads, such as an environment variable in the shell of each agent.
- Calmer allocates none. It does not pick, reserve or track ports, because it does not know how your project starts its servers.
