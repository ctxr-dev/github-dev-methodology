export const MAX_QUOTES = 3;

export const QO = Object.freeze({
  title: "Who decides",
  question: (quote, phrase) => `Your rule already covers this: ${quote}. Who decides ${phrase}?`,
  why: "Calmer found this line in your own files and never overrides your rules silently. Up to three lines are shown, each with its file and line. Calmer reads these files and changes none. It may have missed rules in places it does not look. Your answer is saved at the place you are setting now.",
  yours: "Your rule decides (Calmer stays quiet)",
  calmer: "Calmer decides",
});

const PATTERN_NEXT = "Calmer's pattern decides. You can still type your own pattern next.";

export const QO_TOPICS = Object.freeze({
  "branch-names": Object.freeze({ phrase: "how branches are named", yours: "Calmer makes no branch names and checks none. It only tells the agent the task key.", calmer: PATTERN_NEXT }),
  "pr-titles": Object.freeze({ phrase: "how pull request titles are written", yours: "Calmer writes no titles and checks none. It only tells the agent the task key.", calmer: PATTERN_NEXT }),
  "pr-descriptions": Object.freeze({ phrase: "what a pull request description says", yours: "Calmer writes no descriptions and checks none. It only tells the agent the task key.", calmer: PATTERN_NEXT }),
  "pr-splitting": Object.freeze({ phrase: "how to split a big change", yours: "Calmer still warns about size, but says nothing about how to split.", calmer: "Calmer gives its short guide as default advice. The agent is told that your own rules come first." }),
  review: Object.freeze({ phrase: "who reviews pull requests", yours: "Calmer asks nobody to review. Automatic checks and your rule decide.", calmer: "Calmer asks the reviewers you choose next." }),
});

export const READ_ONLY_PHRASES = Object.freeze({
  "commit-format": "how commits are written",
  worktrees: "how separate work copies are used",
  merging: "how pull requests are merged",
});

export const phraseOf = (topicId) => QO_TOPICS[topicId]?.phrase ?? READ_ONLY_PHRASES[topicId] ?? topicId;

export function placeOf(path, { account, repoRoot = null }) {
  if (repoRoot !== null && path.startsWith(`${repoRoot}/`)) return path.slice(repoRoot.length + 1);
  if (path.startsWith(`${account}/`)) return `~/${path.slice(account.length + 1)}`;
  return path;
}

export const quoteOf = (hit, roots) => `"${hit.quote}" (${placeOf(hit.path, roots)}:${hit.line})`;

export function overlapQuestion(topic, hits, roots) {
  const copy = QO_TOPICS[topic.id];
  const quotes = hits.slice(0, MAX_QUOTES).map((hit) => quoteOf(hit, roots));
  return {
    id: `overlap.${topic.id}`,
    category: topic.category,
    topic: topic.id,
    key: topic.yields.key,
    title: QO.title,
    text: QO.question(quotes.join("; "), copy.phrase),
    why: QO.why,
    quotes,
    options: [
      { id: "yours", text: QO.yours, detail: copy.yours, default: true },
      { id: "calmer", text: QO.calmer, detail: copy.calmer },
    ],
  };
}

export function overlapQuestions({ result, topics, selected, roots }) {
  return topics
    .filter((topic) => topic.yields !== null && selected.includes(topic.category))
    .flatMap((topic) => {
      const hits = result.hits.filter((hit) => hit.topic === topic.id);
      return hits.length === 0 ? [] : [overlapQuestion(topic, hits, roots)];
    });
}

export function overlapWrites(topics, answers) {
  const writes = {};
  for (const [topicId, option] of Object.entries(answers)) {
    const topic = topics.find((entry) => entry.id === topicId && entry.yields !== null);
    if (topic === undefined) throw new RangeError(`calmer: ${topicId} is not a topic that asks who decides`);
    if (option !== "yours" && option !== "calmer") throw new RangeError(`calmer: "${option}" is not an option id of the question about ${topicId}`);
    writes[topic.yields.key] = structuredClone(option === "yours" ? topic.yields.yourRule : topic.yields.calmer);
  }
  return writes;
}
