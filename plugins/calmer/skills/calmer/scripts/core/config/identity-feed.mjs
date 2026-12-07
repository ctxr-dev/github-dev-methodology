import { createGit } from "../worktrees/git.mjs";
import { resolveRepository } from "../worktrees/repository.mjs";

export function githubFeatures(identity, hosts) {
  return identity.host !== "local" && hosts.includes(identity.host);
}

export function identityFeed({ exec, cwd }) {
  const repo = resolveRepository({ git: createGit({ exec }), cwd });
  return repo === null ? null : { root: repo.root, identity: repo.identity };
}
