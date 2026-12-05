import { isLive } from "./questions.mjs";

const DERIVED = Object.freeze({
  "merge-methods": (settings) => settings.mergeMethods.length > 1,
  "epic-type-missing": (settings) => !settings.issueTypes.some((name) => name.toLowerCase() === "epic"),
});
const NOTHING = Object.freeze({ facts: Object.freeze({}), warnings: Object.freeze([]) });

const reasonOf = (error) => (error instanceof Error ? error.message : String(error));

function pendingQuestions(state) {
  if (state.scope !== "repo") return [];
  return [...state.copy.questions.values()].filter((question) => Object.hasOwn(DERIVED, question.fact) && state.facts[question.fact] === undefined && isLive(question, { ...state, facts: { ...state.facts, [question.fact]: true } }));
}

const unreadLine = ({ owner, repo }, pending, error) => `Calmer could not read the GitHub settings of ${owner}/${repo} (${reasonOf(error)}), so it left out these questions: ${pending.map((question) => question.short).join(", ")}. Run init again once that works.`;

export async function readHostFacts(state, governanceOf) {
  const pending = pendingQuestions(state);
  if (pending.length === 0) return NOTHING;
  try {
    const governance = governanceOf();
    if (governance === null || governance === undefined) return NOTHING;
    const settings = await governance.read();
    return { facts: Object.fromEntries(pending.map((question) => [question.fact, DERIVED[question.fact](settings)])), warnings: [] };
  } catch (error) {
    return { facts: {}, warnings: [unreadLine(state.identity, pending, error)] };
  }
}
