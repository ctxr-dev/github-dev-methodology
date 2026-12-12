import { StringDecoder } from "node:string_decoder";
import { homedir } from "node:os";
import { allowDigest, ensureKey, loadAllowlist, loadKey, recordBlock } from "./allow.mjs";
import { genericToken } from "./mask.mjs";
import { lfsObjectParts } from "./pushlfs.mjs";
import { createCollector, namesArgs, pairParts } from "./pushnames.mjs";
import { GIT_ENV, changesGitlink, git, listRange, recurseMode, resolvePush, tagObjects } from "./pushrange.mjs";
import { clearPushRecord, exactDigestOf, fileValues, findClearedRecord, pluginVersion, readPushRecord, recordRemote, remoteStatus, scanEpoch, secretsTreeDigest, writePushRecord } from "./scanrecord.mjs";
import { fill } from "./status.mjs";

export const PART_CAP_BYTES = 10 * 1024 * 1024;
export const DEADLINE_MS = 40000;
const COMMIT_MESSAGE_FILE = "commit message";
const TAG_MESSAGE_FILE = "tag message";
const DIFF = ["diff-tree", "-r", "-p", "--root", "-c", "--no-renames", "--no-ext-diff", "--no-textconv", "--text"];
const PARENT_DIFF = ["diff-tree", "-r", "-p", "--no-renames", "--no-ext-diff", "--no-textconv", "--text"];
const HUNK = /^(@{2,}) (.*?) @{2,}/;
const NO_CONTENT = /^Subproject commit /;
const TOO_LARGE_STATUS = 128;
const PREVIEW_CHARS = 120;

export function createReader(emit, cap = PART_CAP_BYTES) {
  let part = null;
  let columns = 0;
  let line = 0;
  let inHunk = false;
  let tail = "";
  let overflow = false;
  const finish = () => {
    if (part !== null) emit(part);
    part = null;
  };
  const begin = (combined) => {
    finish();
    part = { file: null, blob: null, combined, binary: false, added: [], bytes: 0 };
    inHunk = false;
  };
  function row(raw) {
    const text = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
    if (text.startsWith("diff --git ")) return begin(false);
    if (text.startsWith("diff --cc ") || text.startsWith("diff --combined ")) return begin(true);
    if (part === null) return undefined;
    const hunk = HUNK.exec(text);
    if (hunk !== null) {
      columns = hunk[1].length - 1;
      line = Number([...hunk[2].matchAll(/\+(\d+)/g)].pop()?.[1] ?? 1);
      inHunk = true;
      return undefined;
    }
    if (!inHunk) {
      if (/^Binary files(?: .*)? differ$/.test(text)) part.binary = true;
      return undefined;
    }
    if (text.startsWith("\\") || text.length < columns) return undefined;
    const marks = text.slice(0, columns);
    const content = text.slice(columns);
    if (NO_CONTENT.test(content)) return undefined;
    if (/^\++$/.test(marks)) {
      part.added.push({ line, text: content });
      part.bytes += text.length + 1;
      if (part.bytes > cap) overflow = true;
    }
    if (!marks.includes("-")) line += 1;
    return undefined;
  }
  return {
    feed(text) {
      const rows = (tail + text).split("\n");
      tail = rows.pop();
      rows.forEach(row);
      return overflow;
    },
    end(text = "") {
      if (tail + text !== "") row(tail + text);
      tail = "";
      finish();
      return overflow;
    },
  };
}

async function scanPart(part, ctx) {
  const text = part.added.map((item) => item.text).join("\n");
  const { hits, complete } = await ctx.masker.scan(text, { profile: "block" });
  if (!complete) return { incomplete: true, findings: [] };
  const starts = [0];
  for (let at = text.indexOf("\n"); at >= 0; at = text.indexOf("\n", at + 1)) starts.push(at + 1);
  const findings = [];
  for (const hit of hits) {
    const value = text.slice(hit.start, hit.end);
    if (ctx.allow?.covers({ rule: hit.rule, value, repo: ctx.repo, file: part.file }) === true) continue;
    const index = starts.filter((start) => start <= hit.start).length - 1;
    const added = part.added[index];
    const shown = (await ctx.masker.mask(added.text)).slice(0, PREVIEW_CHARS);
    findings.push({ rule: hit.rule, label: hit.label, length: hit.length, file: part.file, line: added.line, value, preview: shown === added.text ? genericToken(hit.length) : shown });
  }
  return { incomplete: false, findings };
}

async function streamGit(ctx, args, reader) {
  const decoder = new StringDecoder("utf8");
  const controller = new AbortController();
  const result = await ctx.exec.execStream("git", args, {
    cwd: ctx.cwd,
    env: GIT_ENV,
    signal: controller.signal,
    onChunk: (chunk, stream) => {
      if (stream === "stdout" && reader.feed(decoder.write(chunk))) controller.abort();
    },
  });
  const overflow = reader.end(decoder.end());
  return { overflow, status: result.status, stopped: result.stopped === true };
}

async function readCommit(ctx, flags, ids) {
  const patches = [];
  const reader = createReader((part) => patches.push(part), ctx.cap);
  const listing = createCollector(ctx.cap);
  const [patch, names] = await Promise.all([streamGit(ctx, [...flags, ...ids], reader), streamGit(ctx, [...namesArgs(flags), ...ids], listing)]);
  const read = { overflow: patch.overflow || names.overflow, status: patch.status === 0 ? names.status : patch.status, stopped: patch.stopped || names.stopped };
  const named = read.overflow || read.stopped || read.status !== 0 ? [] : pairParts(patches, listing.text());
  return { ...read, parts: named ?? [], mismatch: named === null };
}

async function readParents(ctx, commit) {
  const reads = [];
  for (const parent of commit.parents) reads.push(await readCommit(ctx, PARENT_DIFF, [parent, commit.id]));
  const failed = reads.some((read) => read.status !== 0 || read.stopped || read.overflow || read.mismatch);
  return { failed, parts: failed ? [] : reads.flatMap((read) => read.parts) };
}

function createMessageReader(cap, file) {
  let object = "";
  const take = (text) => {
    object += text;
    return object.length > cap;
  };
  return {
    feed: take,
    end: take,
    part() {
      const at = object.indexOf("\n\n");
      const lines = (at < 0 ? "" : object.slice(at + 2)).split("\n").map((line) => (line.endsWith("\r") ? line.slice(0, -1) : line));
      return { file, combined: false, binary: false, added: lines.map((text, index) => ({ line: index + 1, text })) };
    },
  };
}

async function readMessage(ctx, kind, id) {
  const reader = createMessageReader(ctx.cap, kind === "tag" ? TAG_MESSAGE_FILE : COMMIT_MESSAGE_FILE);
  const read = await streamGit(ctx, ["cat-file", kind, id], reader);
  return { ...read, part: reader.part() };
}

async function scanTags(ctx, tags, outcome) {
  for (const tag of tags) {
    if (ctx.deadline?.() === true) return { ...outcome, tooLarge: true };
    const tagRead = await readMessage(ctx, "tag", tag);
    if (tagRead.overflow) return { ...outcome, tooLarge: true };
    if (tagRead.status !== 0 || tagRead.stopped) return { ...outcome, unreadable: true };
    const heard = await scanPart(tagRead.part, ctx);
    if (heard.incomplete) return { ...outcome, tooLarge: true };
    outcome.findings.push(...heard.findings.map((finding) => ({ ...finding, commit: tag })));
  }
  return outcome;
}

export async function scanRange(ctx, commits, tags = []) {
  const outcome = { findings: [], tooLarge: false, binaryMerge: false, unreadable: false };
  for (const commit of commits) {
    if (ctx.deadline?.() === true) return { ...outcome, tooLarge: true };
    const [read, message] = await Promise.all([readCommit(ctx, DIFF, [commit.id]), readMessage(ctx, "commit", commit.id)]);
    if (read.overflow) return { ...outcome, tooLarge: true };
    if (read.status === TOO_LARGE_STATUS) return { ...outcome, tooLarge: true };
    if (read.status !== 0 || read.stopped || read.mismatch) return { ...outcome, unreadable: true };
    for (const part of read.parts) {
      let parts = [part];
      if (part.combined && part.binary) {
        if (!ctx.rereadMerges) return { ...outcome, binaryMerge: true };
        const again = await readParents(ctx, commit);
        parts = again.parts.filter((item) => item.file === part.file);
        if (again.failed || parts.length === 0) return { ...outcome, unreadable: true };
      }
      for (const item of parts) {
        const found = await scanPart(item, ctx);
        if (found.incomplete) return { ...outcome, tooLarge: true };
        outcome.findings.push(...found.findings.map((finding) => ({ ...finding, commit: commit.id })));
      }
    }
    const lfs = lfsObjectParts(ctx, read.parts);
    if (lfs.status !== "ok") return { ...outcome, [lfs.status]: true };
    for (const item of lfs.parts) {
      const found = await scanPart(item, ctx);
      if (found.incomplete) return { ...outcome, tooLarge: true };
      outcome.findings.push(...found.findings.map((finding) => ({ ...finding, commit: commit.id })));
    }
    if (message.overflow) return { ...outcome, tooLarge: true };
    if (message.status !== 0 || message.stopped) return { ...outcome, unreadable: true };
    const heard = await scanPart(message.part, ctx);
    if (heard.incomplete) return { ...outcome, tooLarge: true };
    outcome.findings.push(...heard.findings.map((finding) => ({ ...finding, commit: commit.id })));
  }
  return scanTags(ctx, tags, outcome);
}

export async function computeEpoch({ home, atomic, masker, root, engines = [], now = Date.now() }) {
  const key = loadKey(home);
  const values = fileValues({ folders: [root, homedir()], key });
  return scanEpoch({
    version: pluginVersion(),
    treeDigest: secretsTreeDigest(),
    datasetDigest: (await masker.status()).digest,
    exactDigest: exactDigestOf(values, key),
    allowDigest: allowDigest({ home, atomic, now }),
    engines,
  });
}

const deny = (reason, id = null) => ({ decision: "deny", reason, id });
const allowOf = ({ allow, home, now }) => (allow === undefined ? loadAllowlist({ home, now }) : allow);

async function refuse(deps, resolved, kind, now) {
  const key = await ensureKey(deps).catch(() => null);
  if (key === null) return deny(deps.texts.blockNotSaved);
  const { home, atomic, masker, root, engines = [] } = deps;
  const epoch = await computeEpoch({ home, atomic, masker, root, engines, now });
  const id = await writePushRecord({ home, atomic, key, push: pushIdentity(resolved, deps.repo, epoch), now }).catch(() => null);
  if (id === null) return deny(deps.texts.blockNotSaved);
  return deny(fill(deps.texts[kind], { id }), id);
}

function pushIdentity(resolved, repo, epoch) {
  if (!resolved.ok) return { repo, tips: [], remote: "(unresolved)", urlIdentity: "", trackingTips: [], epoch };
  return { repo, tips: resolved.tips, remote: resolved.remote, urlIdentity: resolved.urlIdentity, trackingTips: resolved.trackingTips, epoch };
}

function commitsFor({ deps, resolved, key }) {
  const known = resolved.target.kind !== "named" || remoteStatus({ home: deps.home, atomic: deps.atomic, key, repo: deps.repo, name: resolved.remote, urlId: resolved.urlIdentity }) === "known";
  if (known) return resolved.commits;
  const widened = listRange({ exec: deps.exec, cwd: deps.cwd, target: { kind: "url" }, tips: resolved.tips, mirror: resolved.parsed.flags.mirror });
  return widened.ok ? widened.commits : resolved.commits;
}

export async function checkPush(deps) {
  const { exec, cwd, words, texts, masker, home, atomic, root, repo, clock = Date.now, deadlineMs = DEADLINE_MS, engines = [] } = deps;
  const now = clock();
  const startedAt = deps.startedAt ?? now;
  const resolved = resolvePush({ exec, cwd, words });
  const epoch = await computeEpoch({ home, atomic, masker, root, engines, now });
  const push = pushIdentity(resolved, repo, epoch);
  if (!resolved.ok || resolved.shallow) return refuse(deps, resolved, "pushUnreadable", now);
  const key = loadKey(home);
  const cleared = findClearedRecord({ home, atomic, key, push });
  if (cleared !== null) return { decision: "allow", reason: null, id: cleared.id };
  if (["on-demand", "only"].includes(recurseMode(exec, cwd, resolved.parsed)) && changesGitlink(exec, cwd, resolved.commits)) return deny(texts.pushSubmodule);
  const ctx = { exec, cwd, masker, allow: allowOf({ allow: deps.allow, home, now }), repo, cap: PART_CAP_BYTES, rereadMerges: false, deadline: () => clock() - startedAt > deadlineMs };
  const outcome = await scanRange(ctx, commitsFor({ deps, resolved, key }), resolved.tags);
  if (outcome.unreadable) return refuse(deps, resolved, "pushUnreadable", now);
  if (outcome.binaryMerge) return refuse(deps, resolved, "pushBinaryMerge", now);
  if (outcome.tooLarge) return refuse(deps, resolved, "pushTooLarge", now);
  if (outcome.findings.length === 0) {
    await recordRemote({ home, atomic, key, repo, name: resolved.remote, urlId: resolved.urlIdentity }).catch(() => null);
    return { decision: "allow", reason: null, id: null };
  }
  const first = outcome.findings[0];
  const saved = await recordBlock({ home, atomic, hit: { rule: first.rule, repo, file: first.file, value: first.value, preview: first.preview }, now });
  const base = fill(texts.deny, { target: "push", label: first.label, length: first.length, line: first.line, masked: genericToken(first.length) });
  return deny(saved.id === null ? `${base} ${texts.blockNotSaved}` : `${base} ${fill(texts.codex, { id: saved.id })}`, saved.id);
}

export async function scanById({ id, exec, cwd, masker, home, atomic, root, repo, texts, allow, engines = [], now = Date.now() }) {
  const key = loadKey(home);
  const found = readPushRecord({ home, atomic, key, id });
  if (found.status !== "ok") return { exit: 1, lines: [texts.scanUnknownId] };
  const record = found.record;
  if (record.repo !== repo) return { exit: 1, lines: [texts.scanOtherRepo] };
  if (record.epoch !== (await computeEpoch({ home, atomic, masker, root, engines, now }))) return { exit: 1, lines: [texts.scanOtherEpoch] };
  const target = record.remote === "(url)" ? { kind: "url" } : { kind: "named", name: record.remote };
  const listed = listRange({ exec, cwd, target, tips: record.tips, mirror: false });
  if (!listed.ok || listed.shallow) return { exit: 1, lines: [texts.scanUnreadable] };
  const tags = tagObjects((args, extra) => git(exec, cwd, args, extra), record.tips);
  if (tags === null) return { exit: 1, lines: [texts.scanUnreadable] };
  const commits = listed.commits;
  const ctx = { exec, cwd, masker, allow: allowOf({ allow, home, now }), repo, cap: Infinity, rereadMerges: true, deadline: null };
  const outcome = await scanRange(ctx, commits, tags);
  if (outcome.unreadable || outcome.tooLarge || outcome.binaryMerge) return { exit: 1, lines: [texts.scanUnreadable] };
  if (outcome.findings.length > 0) {
    const shown = outcome.findings.slice(0, 50).map((item) => `${item.commit.slice(0, 12)} ${item.file}:${item.line} ${item.label}: ${item.preview}`);
    const more = outcome.findings.length > 50 ? [`${outcome.findings.length - 50} more`] : [];
    return { exit: 1, lines: [...shown, ...more], data: { findings: outcome.findings.length } };
  }
  try {
    await clearPushRecord({ home, atomic, key, record, now });
  } catch {
    return { exit: 1, lines: [texts.scanNotSaved] };
  }
  return { exit: 0, lines: [fill(texts.scanClean, { count: commits.length })], data: { cleared: true } };
}
