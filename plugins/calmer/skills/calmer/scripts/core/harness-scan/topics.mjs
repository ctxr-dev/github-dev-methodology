import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { compileSchema } from "../data.mjs";

export const TOPICS_PATH = join(dirname(fileURLToPath(import.meta.url)), "../../../assets/data/overlap-topics.json");
export const PATTERN_TOTAL = 12;
export const YIELDING_TOTAL = 5;
const NAME = "^[a-z][a-z0-9-]*$";
const KEY = "^[a-z][a-z0-9_]*(?:\\.[a-z][a-z0-9_]*)*$";

const YIELD = {
  type: "object",
  required: ["key", "yourRule", "calmer"],
  properties: { key: { type: "string", pattern: KEY }, yourRule: {}, calmer: {} },
  additionalProperties: false,
};

const SCHEMA = compileSchema({
  type: "object",
  required: ["v", "topics"],
  properties: {
    v: { const: 1 },
    topics: {
      type: "array",
      minItems: 1,
      items: {
        type: "object",
        required: ["id", "category", "yields", "patterns"],
        properties: {
          id: { type: "string", pattern: NAME },
          category: { type: "string", pattern: NAME },
          yields: { oneOf: [{ type: "null" }, YIELD] },
          patterns: { type: "array", minItems: 1, items: { type: "string", minLength: 1, maxLength: 300 } },
        },
        additionalProperties: false,
      },
    },
  },
  additionalProperties: false,
});

export function topicProblems(value) {
  const problems = SCHEMA(value);
  if (problems.length > 0) return problems;
  const ids = value.topics.map((topic) => topic.id);
  if (new Set(ids).size !== ids.length) problems.push("a topic id is repeated");
  const patterns = value.topics.flatMap((topic) => topic.patterns);
  if (patterns.length !== PATTERN_TOTAL) problems.push(`the data must hold ${PATTERN_TOTAL} line patterns and holds ${patterns.length}`);
  const yielding = value.topics.filter((topic) => topic.yields !== null).length;
  if (yielding !== YIELDING_TOTAL) problems.push(`${YIELDING_TOTAL} topics must yield a value and ${yielding} do`);
  for (const source of patterns) {
    try {
      new RegExp(source, "iu");
    } catch (error) {
      problems.push(`the pattern ${source} does not compile: ${error.message}`);
    }
  }
  return problems;
}

export function loadTopics(path = TOPICS_PATH) {
  const value = JSON.parse(readFileSync(path, "utf8"));
  const problems = topicProblems(value);
  if (problems.length > 0) throw new Error(`calmer: ${path}: ${problems.join("; ")}`);
  return Object.freeze(value.topics.map((topic) => Object.freeze({ ...topic, matchers: topic.patterns.map((source) => new RegExp(source, "iu")) })));
}

export const topicsOfLine = (topics, line) => topics.filter((topic) => topic.matchers.some((matcher) => matcher.test(line)));
