import { LINE_LIMIT, cutLines, redactText } from "../drift/redact.mjs";
import { MIN_TOKEN } from "./private-strings.mjs";
import { UPSTREAM_SLUG } from "./record.mjs";
import { hideHome, homeForms, scrubPaths, unescapeSlashes } from "./path-scrub.mjs";

export const BUNDLE_VERSION = 2;
export const FAILING_OUTPUT_LINES = LINE_LIMIT;
const CLIENT_NAMES = Object.freeze(["claude", "codex", "omp", "unknown"]);
const VERSION = /^[0-9A-Za-z][0-9A-Za-z._+-]{0,39}$/;
const SHORT = /^[a-z0-9_]{2,16}$/;
const HTTPS_LINK = /^https:\/\/[A-Za-z0-9.-]+(?:\/[^\s@]*)?$/;
const FILE_URL = /\bfile:\/\/(?:localhost)?(?=\/)/gi;
const LINE_CAP = 300;
const MIN_HIDDEN_LENGTH = 3;
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const letterOnlyName = (name) => new RegExp(`(?<![A-Za-z])${escape(name)}(?![A-Za-z])`, "gi");

const matching = (pattern, value) => (typeof value === "string" && pattern.test(value) ? value : null);
const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);

function scrubber({ who = {}, hide = [] }) {
  const names = hide.filter((name) => typeof name === "string" && name.length >= MIN_HIDDEN_LENGTH).map((name) => (name.length >= MIN_TOKEN ? letterOnlyName(name) : new RegExp(`(?<![A-Za-z0-9_-])${escape(name)}(?![A-Za-z0-9_-])`, "gi")));
  const homes = homeForms(who.home);
  const hidden = (text) => redactText(scrubPaths(hideHome(unescapeSlashes(text).replace(FILE_URL, ""), homes)), { user: who.user });
  return (text) => names.reduce((out, name) => out.replace(name, "<name>"), hidden(text));
}

const line = (scrub, value) => (typeof value === "string" ? scrub(value).split("\n")[0].slice(0, LINE_CAP) : null);

function driftOf(row, scrub) {
  if (!isObject(row)) return null;
  const plain = isObject(row.plain) ? row.plain : {};
  return { what: line(scrub, plain.what), affects: line(scrub, plain.affects), changelog: matching(HTTPS_LINK, row.changelog) };
}

function failingOf(found, scrub) {
  if (!isObject(found)) return null;
  const output = cutLines(scrub(String(found.output ?? "")), FAILING_OUTPUT_LINES);
  return { command: line(scrub, found.command), output: output.text };
}

export function buildBundle(input, options = {}) {
  const scrub = scrubber(options);
  const calmer = isObject(input.calmer) ? input.calmer : {};
  const client = isObject(input.client) ? input.client : {};
  const os = isObject(input.os) ? input.os : {};
  return {
    v: BUNDLE_VERSION,
    calmer: { version: matching(VERSION, calmer.version) },
    client: { name: CLIENT_NAMES.includes(client.name) ? client.name : "unknown", version: matching(VERSION, client.version) },
    os: { platform: matching(SHORT, os.platform), release: matching(VERSION, os.release), arch: matching(SHORT, os.arch) },
    node: matching(VERSION, input.node),
    gh: matching(VERSION, input.gh),
    git: matching(VERSION, input.git),
    drift: driftOf(input.drift, scrub),
    failing: failingOf(input.failing, scrub),
  };
}

export async function assertBundleSendable(bundle, assertSendable) {
  await assertSendable(JSON.stringify(bundle, null, 2), { repo: UPSTREAM_SLUG });
}
