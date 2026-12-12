import { graphqlHandler } from "../gql-handler.mjs";
import { materialize } from "./mark-ready.mjs";

export const operation = "request-reviews-by-login";

const NOT_FOUND = { type: "NOT_FOUND", message: "Could not resolve to a PullRequest with the requested id." };

const BOT_SUFFIX = "[bot]";
const graphqlLogin = (kind, login) => (kind === "Bot" && login.endsWith(BOT_SUFFIX) ? login.slice(0, -BOT_SUFFIX.length) : login);
const personRow = (directory, login) => (directory.users?.[login] === undefined ? null : { kind: directory.users[login].kind, id: directory.users[login].id, login, nodeLogin: graphqlLogin(directory.users[login].kind, login) });
const teamRow = (slug, team) => ({ kind: "Team", id: team.id, login: slug, slug: slug.split("/").at(-1), organization: slug.includes("/") ? slug.split("/")[0] : undefined });

function reviewersOf(input, directory) {
  const people = [...(input.userLogins ?? []), ...(input.botLogins ?? [])].map((login) => personRow(directory, login)).filter(Boolean);
  const teams = (input.teamSlugs ?? []).filter((slug) => directory.teams?.[slug] !== undefined).map((slug) => ({ slug, team: directory.teams[slug] }));
  const swapped = teams.filter(({ team }) => team.swap === true).flatMap(({ team }) => (team.members ?? []).map((login) => personRow(directory, login)).filter(Boolean));
  const kept = teams.filter(({ team }) => team.swap !== true).map(({ slug, team }) => teamRow(slug, team));
  return { asked: [...people, ...teams.map(({ slug, team }) => teamRow(slug, team))], added: [...people, ...swapped, ...kept] };
}

const handler = graphqlHandler({
  operation, type: "mutation", roots: ["requestReviewsByLogin"],
  resolve(root, { world, args }) {
    const input = args.input ?? {};
    const pull = world.reviewRequests?.[input.pullRequestId];
    if (pull === undefined) return { error: NOT_FOUND };
    materialize(world, pull);
    const { asked, added } = reviewersOf(input, world.reviewDirectory ?? {});
    const kept = input.union === true ? pull.requested : [];
    pull.requested = [...kept, ...added].filter((item, at, list) => list.findIndex((other) => other.id === item.id) === at);
    pull.asked.push(...asked.map((row) => ({ ...row, at: world.clock.now })));
    return { value: { clientMutationId: null } };
  },
});

export const match = handler.match;
export const handle = handler.handle;
