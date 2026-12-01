import { requestReviews } from "../../../plugins/calmer/skills/calmer/scripts/providers/github/review-requests.mjs";
import { createFakeGh } from "../../helpers/fake-gh/install.mjs";
import { materialize } from "../../helpers/fake-gh/handlers/mark-ready.mjs";
import { seedWorld } from "../../helpers/fake-gh/seed.mjs";
import { askedRow, bot, person, requestedRow, snapshotOf, teamOf } from "./snapshots.mjs";

export const PR = "PR_kwDO7";
export const REF = { id: "github.com/o/r#7" };
const KINDS = { User: "human", Bot: "bot", Team: "team" };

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

const personOf = (row) => (row.kind === "Bot" ? bot(row.login.replace("[bot]", ""), { id: row.id }) : person(row.login, { id: row.id }));

export function snapshotOver(fake, { viewerPermission = "write", assignees = [], codeowners = null, rules = [] } = {}) {
  return async () => {
    const world = fake.world();
    const pull = world.reviewRequests[PR];
    materialize(world, pull);
    return snapshotOf({
      viewerPermission, draft: pull.draft,
      requested: pull.requested.filter((row) => row.kind !== "Team").map((row) => requestedRow(personOf(row), row.at)),
      review: {
        nodeId: PR, readyAt: pull.readyAt, assignees, codeowners, rules,
        requestedTeams: pull.requested.filter((row) => row.kind === "Team").map((row) => teamOf(row.login)),
        asked: pull.asked.map((row) => askedRow(KINDS[row.kind], row.id, row.login, row.at)),
      },
    });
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
