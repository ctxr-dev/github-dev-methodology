import { readFileSync } from "node:fs";
import { emptyWorld } from "./world.mjs";

const FIXTURES = new URL("../../fixtures/fake-gh/", import.meta.url);
const DEFAULT_VIEWER = Object.freeze({ login: "fake-user", id: 1, name: null, email: null });

export const nodeId = (type, id) => Buffer.from(`0${type.length}:${type}${id}`).toString("base64");

export const readFixture = (relative) => JSON.parse(readFileSync(new URL(relative, FIXTURES), "utf8"));

function repoRecord(slug, given, index) {
  const [owner, name] = slug.split("/");
  return { id: 100 + index, name, private: true, default_branch: "main", archived: false, fork: false, has_issues: true, delete_branch_on_merge: false, owner: { login: owner, id: 10 + index, type: "Organization" }, permissions: { admin: false, maintain: false, push: true, triage: true, pull: true }, ...given };
}

export function seedWorld({ viewer = {}, repos = [], ...rest } = {}) {
  const who = { ...DEFAULT_VIEWER, ...viewer };
  const entries = repos.map((repo, index) => (typeof repo === "string" ? [repo, repoRecord(repo, {}, index)] : [repo.slug, repoRecord(repo.slug, repo.record ?? {}, index)]));
  return emptyWorld({ auth: { login: who.login }, viewer: who, repos: Object.fromEntries(entries), ...rest });
}
