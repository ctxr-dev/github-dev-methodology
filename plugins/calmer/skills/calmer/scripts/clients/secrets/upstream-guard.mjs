import { identityOf } from "../../core/authority/contribute-facts.mjs";
import { lex } from "../../core/authority/lexer.mjs";
import { listRecords } from "../../core/contribute/record.mjs";
import { checkPrivateStrings, privateStringsReason } from "../../core/contribute/private-strings.mjs";
import { createUpstreamTextCheck, repoFlagValue, targetsOf } from "../../core/contribute/upstream-text.mjs";
import { UPSTREAM_ALIASES, UPSTREAM_TARGET } from "../../core/ports.mjs";
import { splitCommand } from "../../core/secrets/outbound.mjs";
import { createGit } from "../../core/worktrees/git.mjs";
import { redirectsOf as readRedirects } from "../call-target.mjs";

const UPSTREAM_IDENTITIES = [UPSTREAM_TARGET, ...UPSTREAM_ALIASES].map((identity) => identity.toLowerCase());
const UPSTREAM_IDENTITY = UPSTREAM_TARGET.toLowerCase();
const UPSTREAM_SLUG = UPSTREAM_IDENTITY.split("/").slice(1).join("/");
const GH_REPO = /^GH_REPO=(.*)$/;
const ASSIGNMENT = /^[A-Za-z_]\w*=/;
const AIMED_FOLDER = "CALMER_AIMED_FOLDER";
const UNMAPPABLE = "?";
const GITHUB_TOOL = /github/i;
const READ_TOOL = /(?:^|_)(?:get|list|search)_/;
const SENDERS = new Set(["gh", "curl", "wget"]);
const TEXT_FLAGS = new Set(["-b", "--body", "-t", "--title", "-n", "--notes", "--desc", "--message", "-m", "-f", "-F", "--field", "--raw-field", "--body-file", "--notes-file", "--input", "-d", "--data", "--data-raw", "--data-binary", "--data-urlencode", "--json", "-H", "--header"]);

const once = (make) => {
  let made = false;
  let value;
  return () => {
    if (!made) {
      value = make();
      made = true;
    }
    return value;
  };
};

const remembered = (read) => {
  const known = new Map();
  return (key) => {
    if (!known.has(key)) known.set(key, read(key));
    return known.get(key);
  };
};

const sentenceOf = (message) => {
  const text = message.replace(/^calmer: /, "");
  return `${text[0].toUpperCase()}${text.slice(1)}.`;
};

function withoutTexts(words) {
  const kept = [];
  for (let at = 0; at < words.length; at += 1) {
    const name = words[at].split("=", 1)[0];
    if (!TEXT_FLAGS.has(name)) kept.push(words[at]);
    else if (name === words[at]) at += 1;
  }
  return kept;
}

const commandOf = (words) => {
  const start = words.findIndex((word) => !ASSIGNMENT.test(word));
  return start < 0 ? [] : words.slice(start);
};

const programNormalised = (words) => (words.length === 0 ? words : [words[0].slice(words[0].lastIndexOf("/") + 1).toLowerCase(), ...words.slice(1)]);

const reposIn = (pieces) => pieces.flatMap((words) => words.map((word) => GH_REPO.exec(word)?.[1]).filter((value) => value !== undefined));

function repoInputs(words, env) {
  const values = [];
  for (let at = 1; at < words.length; at += 1) {
    const value = repoFlagValue(words, at);
    if (value !== null) values.push(value);
  }
  if (typeof env?.GH_REPO === "string") values.push(env.GH_REPO);
  return values;
}

const cannotMap = (value) => targetsOf({ words: ["x", value], env: {} }).length === 0;

function stringsOf(value, found = []) {
  if (typeof value === "string") found.push(value);
  else if (Array.isArray(value)) value.forEach((item) => stringsOf(item, found));
  else if (value !== null && typeof value === "object") Object.values(value).forEach((item) => stringsOf(item, found));
  return found;
}

const isSend = (call) => {
  if (call?.kind !== "mcp") return true;
  const named = typeof call.input?.owner === "string" || typeof call.input?.repo === "string";
  return (named || GITHUB_TOOL.test(call.name ?? "")) && !READ_TOOL.test(String(call.name ?? "").toLowerCase());
};

export function createUpstreamGuard({ kit, ports, cwd }) {
  const piecesOf = remembered(splitCommand);
  const reposOf = (command) => reposIn(piecesOf(command));
  const textlessOf = remembered(withoutTexts);
  const redirectsOf = remembered((command) => readRedirects(command, cwd));
  const git = createGit({ exec: kit.exec });
  const records = once(() => listRecords({ home: kit.home }));
  const sessionRoot = once(() => git.text(cwd, ["rev-parse", "--show-toplevel"]));
  const remotesOf = remembered((folder) => {
    const names = git.text(folder, ["remote"]);
    if (names === null || names === "") return [];
    return names.split("\n").flatMap((name) => (git.text(folder, ["remote", "get-url", "--all", name]) ?? "").split("\n")).map(identityOf).filter((identity) => identity !== null);
  });
  const judged = new Map();

  function privateReason(text) {
    const result = checkPrivateStrings({
      home: kit.home, exec: kit.exec, env: kit.env, who: ports.who, sessionRoot: sessionRoot(),
      public: records().map((record) => record.login).filter((login) => typeof login === "string"),
    }, [{ place: "text", text }]);
    return result.ok ? null : privateStringsReason(result);
  }

  const judge = async (text) => {
    if (!judged.has(text)) judged.set(text, Promise.resolve().then(() => privateReason(text)));
    return judged.get(text);
  };

  function cwdSlug({ words, env }) {
    if (repoInputs(words, env).some(cannotMap)) return null;
    const identities = remotesOf(typeof env?.[AIMED_FOLDER] === "string" ? env[AIMED_FOLDER] : cwd);
    if (identities.length === 0) return null;
    return identities.some((identity) => UPSTREAM_IDENTITIES.includes(identity)) ? UPSTREAM_SLUG : identities[0];
  }

  const aimed = createUpstreamTextCheck({ hasRecord: () => records().length > 0, judge, upstreamSlug: UPSTREAM_SLUG, cwdSlug });

  async function extraCheck({ text, words, env, call }) {
    if (!isSend(call)) return null;
    const inline = call?.kind === "bash" ? reposOf(call.command) : [];
    const redirects = call?.kind === "bash" ? redirectsOf(call.command) : { dirs: [], repos: [], unresolved: false };
    const named = [...new Set([...inline, ...redirects.repos])];
    const variants = [
      ...(named.length === 0 ? [env] : named.map((value) => ({ ...env, GH_REPO: value }))),
      ...redirects.dirs.map((dir) => ({ ...env, [AIMED_FOLDER]: dir })),
      ...(redirects.unresolved ? [{ ...env, GH_REPO: UNMAPPABLE }] : []),
    ];
    const subject = call?.kind === "mcp" ? stringsOf(call.input).join("\n") : text;
    try {
      for (const variant of variants) {
        const found = await aimed({ text: subject, words: textlessOf(words), env: variant, call });
        if (found !== null) return found;
      }
      return null;
    } catch (error) {
      if (error instanceof Error && error.message.startsWith("calmer: ")) return { denied: true, reason: sentenceOf(error.message) };
      throw error;
    }
  }

  async function heredocCheck(request) {
    if (request.class === "mcp" || typeof request.text !== "string") return null;
    const bodies = lex(request.text).heredocs.map((doc) => doc.body).filter((body) => body !== "");
    const senders = piecesOf(request.text).map(commandOf).map(programNormalised).filter((words) => SENDERS.has(words[0]));
    const call = { kind: "bash", command: request.text };
    for (const words of senders) {
      for (const body of bodies) {
        const found = await extraCheck({ text: body, words, env: kit.env, call });
        if (found !== null) return found;
      }
    }
    return null;
  }

  return { extraCheck, heredocCheck };
}
