import { isLive } from "./questions.mjs";

const QUESTION = "Q4.2";
const LINE = "Q4.2-LINE";
const MINIMUM_REVIEWED = 3;
const NOTHING = Object.freeze({ suggestions: Object.freeze([]), warnings: Object.freeze([]) });

const reasonOf = (error) => (error instanceof Error ? error.message : String(error));

export const askedCategories = (parsed) => (parsed.switches.has("questions") ? parsed.categories.split(",").map((entry) => entry.trim()) : []);

const unreadLine = ({ owner, repo }, error) => `Calmer could not read the recent pull requests of ${owner}/${repo} (${reasonOf(error)}), so it suggests no reviewers. Run init again once that works.`;

function wanted(state, categories) {
  const question = state.copy.questions.get(QUESTION);
  return question !== undefined && categories.includes(question.category) && isLive(question, state);
}

export async function readSuggestions(state, governanceOf, categories) {
  if (!wanted(state, categories)) return NOTHING;
  try {
    const governance = governanceOf();
    if (typeof governance?.recentReviewers !== "function") return NOTHING;
    const people = await governance.recentReviewers();
    return { suggestions: people.filter((person) => person.reviewed >= MINIMUM_REVIEWED), warnings: [] };
  } catch (error) {
    return { suggestions: [], warnings: [unreadLine(state.identity, error)] };
  }
}

export function suggestionNotes(state, questions) {
  if (!questions.some((question) => question.id === QUESTION)) return [];
  const template = state.copy.menu.texts[LINE];
  return (state.suggestions ?? []).map((person) => ({ id: LINE, before: QUESTION, text: template.replace("<name>", person.login).replace("<n>", String(person.reviewed)) }));
}
