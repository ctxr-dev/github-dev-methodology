import { readFileSync } from "node:fs";

const LIST_PATH = new URL("./image-skips.json", import.meta.url);
const ENTITIES = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&apos;": "'" };
const TESTCASE = /<testcase\b([^>]*?)(?:\/>|>([\s\S]*?)<\/testcase>)/g;
const NAME = /\bname="([^"]*)"/;
const SKIPPED = /<skipped(?:\s[^>]*?)?\/?>/;
const MESSAGE = /\bmessage="([^"]*)"/;

const decode = (text) => text.replace(/&(?:amp|lt|gt|quot|apos);/g, (entity) => ENTITIES[entity]);

export function skippedTests(xml) {
  const skipped = [];
  for (const [, attributes, body = ""] of xml.matchAll(TESTCASE)) {
    const marker = SKIPPED.exec(body);
    if (marker === null) continue;
    skipped.push({ test: decode(NAME.exec(attributes)?.[1] ?? ""), message: decode(MESSAGE.exec(marker[0])?.[1] ?? "") });
  }
  return skipped;
}

export function loadImageSkips(path = LIST_PATH) {
  return JSON.parse(readFileSync(path, "utf8")).skips;
}

export function excuseSkips(entry, skipped, imageSkips) {
  if (!(entry.skipped > 0)) return entry;
  const excused = skipped.flatMap(({ test, message }) => {
    const listed = imageSkips.find((item) => item.test === test);
    return listed === undefined ? [] : [{ test, message, spec: listed.spec, decision: listed.decision }];
  });
  return excused.length === 0 ? entry : { ...entry, skipped: entry.skipped - excused.length, excused };
}
