import { decidingField, readApi } from "./gh-api.mjs";
import { ask } from "./reasons.mjs";
import { everyGitReading, ghReadings, gitReadings, hasAliasChild, valueOf } from "./rows-kit.mjs";

const THREAD_MUTATIONS = /\b(?:resolveReviewThread|unresolveReviewThread)\b/;
const PULL_REFS = [/^refs\/pull\//, /^pull\/\d+\/(?:head|merge)$/, /^FETCH_HEAD(?:[~^@].*)?$/];
const REF_VERBS = ["fetch", "checkout", "switch"];
const OUTSIDE_LIST_VERBS = new Set(["apply", "read-tree", "checkout-index"]);

function resolvesThreadDirectly(unit, context) {
  return ghReadings(unit)
    .filter(({ command }) => command.canonical === "api")
    .some(({ command }) => {
      const api = readApi(command, context);
      const query = api.endpoint === "graphql" ? decidingField(api, "query") : null;
      return query !== null && query.readable && THREAD_MUTATIONS.test(query.text);
    });
}

const namesPullRef = (operand) => operand.split(":").some((part) => PULL_REFS.some((pattern) => pattern.test(part.replace(/^\+/, ""))));

function namesPullRefVerb(command) {
  const operands = command.operands.map(valueOf);
  if (command.verb === "worktree") return operands[0] === "add" && operands.slice(1).some(namesPullRef);
  return REF_VERBS.includes(command.verb) && operands.some(namesPullRef);
}

function isOutsideTheList(command) {
  if (command.verb === null || command.verbUnreadable) return false;
  const known = command.known || command.builtin;
  if (command.speculative === true && !known) return false;
  return !known || OUTSIDE_LIST_VERBS.has(command.verb);
}

function bringsInOutsideCode(unit, context) {
  const checksOutPullRequest = ghReadings(unit).some(({ command }) => command.canonical === "pr checkout");
  const namesRef = gitReadings(unit).some(({ command }) => namesPullRefVerb(command));
  const unknownVerb = everyGitReading(unit).some(({ command }) => isOutsideTheList(command) && !hasAliasChild(unit, context));
  return checksOutPullRequest || namesRef || unknownVerb;
}

export const rows = [
  {
    id: "thread-resolve",
    match: (unit, context) => (resolvesThreadDirectly(unit, context) ? ask("thread-resolve") : null),
  },
  {
    id: "outside-code",
    match: (unit, context) => (context.calmerRepo === true && bringsInOutsideCode(unit, context) ? ask("outside-code") : null),
  },
];
