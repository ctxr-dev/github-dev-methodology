import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "../../canary/harness.mjs";

export const APPROVED = join(ROOT, "tests", "fixtures", "copy", "approved.md");

export function approvedItems() {
  const items = new Map();
  for (const part of readFileSync(APPROVED, "utf8").split(/^## /m).slice(1)) {
    const newline = part.indexOf("\n");
    const body = part.slice(newline + 1);
    const open = body.indexOf("```\n");
    items.set(part.slice(0, newline).split(" - ")[0], open === -1 ? "" : body.slice(open + 4, body.lastIndexOf("\n```")));
  }
  return items;
}

export function parseQuestion(block) {
  const parsed = { options: [], extras: [] };
  let inOptions = false;
  for (const line of block.split("\n")) {
    let found;
    if ((found = line.match(/^\*\*Short title:\*\* `(.*)`$/))) parsed.short = found[1];
    else if ((found = line.match(/^\*\*Question:\*\* (.*)$/))) parsed.question = found[1];
    else if ((found = line.match(/^\*\*Why this matters:\*\* (.*)$/))) parsed.why = found[1];
    else if (/^\*\*Options.*:\*\*$/.test(line)) inOptions = true;
    else if (inOptions && (found = line.match(/^- \*\*(.*?)\*\*( \[default\])? — (.*)$/))) parsed.options.push({ label: found[1], default: found[2] !== undefined, text: found[3] });
    else if (line.trim() !== "") parsed.extras.push(line);
  }
  return parsed;
}

export function tableRows(block) {
  return block.split("\n").filter((line) => line.startsWith("| ") && !line.startsWith("| Label") && !line.startsWith("| Topic") && !line.startsWith("| Term")).map((line) => line.split("|").slice(1, -1).map((cell) => cell.trim()));
}

export function avoidedTerms() {
  const terms = [];
  for (const [term, how] of tableRows(approvedItems().get("SELFCHECK") ?? "")) {
    if (/^(Avoided|Not used)/.test(how)) terms.push(...term.split(",").map((entry) => entry.trim()).filter((entry) => entry !== ""));
  }
  return terms;
}

export function textsOf(copy) {
  const texts = new Map();
  for (const question of copy.questions.values()) {
    const all = [question.short, question.question, question.why, ...(question.extras ?? []), ...question.options.flatMap((option) => [option.label, option.text])];
    all.forEach((text, index) => texts.set(`${question.id}#${index}`, text));
  }
  for (const [id, text] of Object.entries(copy.menu.texts)) texts.set(`menu:${id}`, text);
  return texts;
}

const QUESTION_ID = /^Q\d+(\.\d+)*$/;
const OWNER_SKIPPED = "Q8.1";

export function approvedTexts(menuIds) {
  const texts = new Map();
  for (const [id, block] of approvedItems()) {
    if (QUESTION_ID.test(id) && id !== OWNER_SKIPPED) {
      const parsed = parseQuestion(block);
      const all = [parsed.short, parsed.question, parsed.why, ...parsed.extras, ...parsed.options.flatMap((option) => [option.label, option.text])];
      all.forEach((text, index) => texts.set(`${id}#${index}`, text));
    } else if (menuIds.includes(id)) texts.set(`menu:${id}`, block);
  }
  return texts;
}

export function lintHits(texts, terms) {
  const hits = [];
  for (const [where, text] of texts) {
    for (const term of terms) {
      if (new RegExp(`(?<![A-Za-z])${term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![A-Za-z])`, "i").test(text)) hits.push(`${where}: ${term}`);
    }
  }
  return hits;
}
