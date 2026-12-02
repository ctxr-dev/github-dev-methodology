import { DRIFT_ID, UPSTREAM_SLUG } from "./world.mjs";

export const SEARCH_PHRASES = Object.freeze([DRIFT_ID.replace("@", " "), "gh --version", "error refused for a rotated value"]);
export const MATCHING_TITLE = SEARCH_PHRASES.join(" ");
export const ISSUE_QUERY = `repo:${UPSTREAM_SLUG} is:issue ${SEARCH_PHRASES.map((phrase) => `"${phrase}"`).join(" ")}`;
export const PULL_QUERY = ISSUE_QUERY.replace(" is:issue ", " is:pr ");

const WHEN = "2026-01-01T00:00:00.000Z";
const ADDRESS = `https://github.com/${UPSTREAM_SLUG}`;

export const issueRow = (number, { title = MATCHING_TITLE, state = "open" } = {}) => ({
  number, id: 9000 + number, html_url: `${ADDRESS}/issues/${number}`, title, body: "", state, created_at: WHEN, creator: "someone-else",
});

export const pullRow = (number, { title = MATCHING_TITLE, state = "closed", merged = false } = {}) => ({
  number, id: 5000 + number, html_url: `${ADDRESS}/pull/${number}`, title, body: "", state, merged, draft: false, maintainer_can_modify: true, created_at: WHEN, closed_at: state === "closed" ? WHEN : null,
  labels: [], headLabel: `someone-else:fix/${number}`, headRef: `fix/${number}`, headLogin: "someone-else", baseRef: "main", baseSlug: UPSTREAM_SLUG, creator: "someone-else",
});

export function seedHistory(c, { issues = [], pulls = [] }) {
  c.world.gh.update((state) => {
    state.contrib.issues = { ...state.contrib.issues, [UPSTREAM_SLUG]: issues };
    state.contrib.pulls = { ...state.contrib.pulls, [UPSTREAM_SLUG]: pulls };
    state.contrib.numbers = { ...state.contrib.numbers, [UPSTREAM_SLUG]: Math.max(100, ...issues.map((row) => row.number), ...pulls.map((row) => row.number)) };
  });
}

export const hitLines = (result) => `${result.stdout}${result.stderr}`.split("\n").filter((line) => line.startsWith("hit: "));
