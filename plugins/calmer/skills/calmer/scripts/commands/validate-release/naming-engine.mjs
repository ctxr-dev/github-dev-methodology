import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PREVIEWS } from "../../core/naming/check.mjs";
import { BUILT_IN, OPTION_IDS, PREFIXED_BRANCH, optionOf } from "../../core/naming/modes.mjs";
import { render } from "../../core/naming/render.mjs";
import { KINDS } from "../../core/naming/tokens.mjs";

const SKILL = "plugins/calmer/skills/calmer";
const ROWS = ["naming.branch", "naming.title", "naming.body", "naming.key_pattern"];
const FIELDS = ["id", "type", "layers", "default", "requires", "since", "category", "profile_derived", "per_reviewer", "yield", "copy"];
const CARDS = "tests/fixtures/naming/cards.json";

function readJson(root, path) {
  const full = join(root, path);
  return existsSync(full) ? JSON.parse(readFileSync(full, "utf8")) : null;
}

function registryProblems(root) {
  const rows = readJson(root, `${SKILL}/assets/registry/naming.json`);
  if (!Array.isArray(rows)) return [`${SKILL}/assets/registry/naming.json must be a list of rows`];
  const ids = rows.map((row) => row?.id);
  const problems = ROWS.filter((id) => !ids.includes(id)).map((id) => `the row ${id} is missing`);
  problems.push(...ids.filter((id) => !ROWS.includes(id)).map((id) => `the row ${id} is not a naming row`));
  for (const row of rows) problems.push(...FIELDS.filter((field) => !(field in row)).map((field) => `the row ${row.id} has no field ${field}`));
  for (const row of rows.filter((entry) => KINDS.some((kind) => entry.id === `naming.${kind}`))) if (row.default?.mode !== "template" || "template" in row.default) problems.push(`the row ${row.id} must default to {"mode":"template"} with no template`);
  return problems;
}

function builtInProblems() {
  const problems = [];
  for (const kind of KINDS) {
    if (/calmer/iu.test(BUILT_IN[kind])) problems.push(`the built-in ${kind} pattern carries a Calmer name`);
    for (const preview of PREVIEWS) {
      try {
        const text = render(kind, BUILT_IN[kind], preview.values);
        if (/calmer/iu.test(text)) problems.push(`the built-in ${kind} preview "${preview.label}" carries a Calmer name`);
      } catch (error) {
        if (error.code !== "missing-value") problems.push(`the built-in ${kind} preview "${preview.label}" fails: ${error.message}`);
      }
    }
  }
  if (optionOf("branch", { mode: "template", template: PREFIXED_BRANCH }) !== "calmer-prefixed") problems.push("the prefix card is not recognised");
  return problems;
}

function cardProblems(root) {
  const cards = readJson(root, CARDS);
  if (!Array.isArray(cards)) return [`${CARDS} must be a list of cards`];
  return OPTION_IDS.filter((id) => !cards.some((card) => card.option === id)).map((id) => `${CARDS} has no card for the option ${id}`);
}

export const checks = [
  { name: "naming rows", run: registryProblems },
  { name: "naming built-in text", run: builtInProblems },
  { name: "naming cards", run: cardProblems },
];
