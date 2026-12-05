import { currentOption } from "./questions.mjs";

export const CARD_QUESTION = "Q5.0";
const CAREFUL = "careful";

function noteId(state) {
  if (state.scope === "global") return "G1";
  if (state.scope !== "repo") return null;
  return currentOption(state.copy.questions.get(CARD_QUESTION), state) === CAREFUL ? null : "G2";
}

export function lockNotes(state, questions) {
  if (!questions.some((question) => question.id === CARD_QUESTION)) return [];
  const id = noteId(state);
  return id === null ? [] : [{ id, before: CARD_QUESTION, text: state.copy.menu.texts[id] }];
}
