import { requestReviews } from "../../../plugins/calmer/skills/calmer/scripts/providers/github/review-requests.mjs";
import { createFakeGh } from "../../helpers/fake-gh/install.mjs";
import { materialize } from "../../helpers/fake-gh/handlers/mark-ready.mjs";
import { seedWorld } from "../../helpers/fake-gh/seed.mjs";
import { buildSnapshot } from "../../../plugins/calmer/skills/calmer/scripts/providers/github/snapshot.mjs";
import { MAPPING, actor, contextOf, rawOf } from "./raw.mjs";

export const PR = "PR_kwDO7";
export const REF = { id: "github.com/o/r#7" };

export const USERS = Object.freeze({
  dana: { kind: "User", id: "id-dana" }, kim: { kind: "User", id: "id-kim" }, owen: { kind: "User", id: "id-owen" }, asa: { kind: "User", id: "id-asa" },
  "copilot-pull-request-reviewer[bot]": { kind: "Bot", id: "id-copilot-pull-request-reviewer" },
});

export function graphqlOver(fake) {
  return async (query, variables) => {
    const result = fake.run(["api", "graphql", "--input", "-"], { input: JSON.stringify({ query, variables }) });
    if (result.status !== 0) {
      const status = Number(/\(HTTP (\d{3})\)/.exec(result.stderr)?.[1]) || undefined;
      let message = result.stderr.trim();
      try {
        message = JSON.parse(result.stdout).message ?? message;
      } catch {
        message = result.stderr.trim();
      }
      throw Object.assign(new Error(message), { status });
    }
    const body = JSON.parse(result.stdout);
    if (body.errors?.length > 0) throw new Error(body.errors[0].message);
    return body.data;
  };
}

const nodeOf = (row) => (row.kind === "Team"
  ? { __typename: "Team", id: row.id, slug: row.slug ?? row.login, organization: row.organization === undefined ? null : { login: row.organization } }
  : { __typename: row.kind, id: row.id, login: row.nodeLogin ?? row.login });
const grantedRule = (name) => ({ type: Object.keys(MAPPING.rules).find((key) => MAPPING.rules[key] === name), parameters: {} });
const codeownersFile = (owners) => ({ dotGithub: { object: { text: `* ${owners.map((owner) => `@${owner}`).join(" ")}`.trim() } }, root: null, docs: null });

export function snapshotOver(fake, { viewerPermission = "write", assignees = [], codeowners = null, rules = [] } = {}) {
  return async () => {
    const world = fake.world();
    const pull = world.reviewRequests[PR];
    materialize(world, pull);
    const events = pull.asked.map((row) => ({ __typename: "ReviewRequestedEvent", createdAt: row.at, requestedReviewer: nodeOf(row) }));
    const ready = pull.readyAt === null || pull.readyAt === undefined ? [] : [{ __typename: "ReadyForReviewEvent", createdAt: pull.readyAt }];
    const raw = rawOf({
      id: PR, isDraft: pull.draft,
      assignees: { nodes: assignees.map((person) => ({ ...actor(person.login, person.kind === "bot" ? "Bot" : "User"), id: person.id })) },
      reviewRequests: { nodes: pull.requested.map((row) => ({ requestedReviewer: nodeOf(row) })) },
      timelineItems: { nodes: [...ready, ...events] },
      baseRef: { branchProtectionRule: null, rules: { nodes: rules.map(grantedRule) }, target: codeowners === null ? { dotGithub: null, root: null, docs: null } : codeownersFile(codeowners) },
    });
    return buildSnapshot({ ...raw, viewerPermission: viewerPermission.toUpperCase() }, contextOf({ ref: REF, nowIso: world.clock.now }));
  };
}

export function reviewWorld(t, { pull = {}, teams = {}, users = USERS, host = {} } = {}) {
  const world = seedWorld({
    repos: ["o/r"],
    reviewRequests: { [PR]: { draft: false, requested: [], asked: [], native: [], nativeAfterSeconds: 1, readyAt: null, ...pull } },
    reviewDirectory: { users, teams },
  });
  const fake = createFakeGh(t, { world });
  const graphql = graphqlOver(fake);
  const changeHost = { snapshot: snapshotOver(fake, host), requestReviews: (ref, wanted) => requestReviews(graphql, ref.nodeId, wanted) };
  const advance = async (ms) => fake.update((current) => { current.clock.now = new Date(Date.parse(current.clock.now) + ms).toISOString(); });
  const mutations = () => fake.calls().filter((entry) => entry.graphql?.roots?.includes("requestReviewsByLogin"));
  const pullNow = () => fake.world().reviewRequests[PR];
  const now = () => Date.parse(fake.world().clock.now);
  return { fake, changeHost, advance, mutations, pullNow, now };
}
