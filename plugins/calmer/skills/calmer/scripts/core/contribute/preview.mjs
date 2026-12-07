import { currentMasker } from "../output.mjs";
import { previewLines } from "../outcomes/round-facts.mjs";
import { buildPreview, readStoredPreview, verifyApply, writePreview } from "../preview.mjs";
import { UPSTREAM_TARGET } from "../ports.mjs";
import { escapeRefused, findRefused } from "../text-classes.mjs";
import { checkCommits } from "./commit-checks.mjs";
import { checkPrivateStrings, privateStringsReason } from "./private-strings.mjs";
import { scanCommits } from "./push-scan.mjs";
import { SEND_KIND } from "./record.mjs";

export { SEND_KIND };

const UPSTREAM_SLUG = UPSTREAM_TARGET.split("/").slice(1).join("/");
const PREVIEW_ID = /^[0-9a-f]{16}$/;
const NO_PRIVATE_NAME = "No private name of this machine is in the diff, the commit messages, the branch name or the text.";
const COMMITS_PASS = "Every commit has your noreply identity, no signature, dates in UTC and only allowed trailers.";
const HIDDEN = "holds hidden characters, which a reader cannot see. Take them out, then try again.";

const hiddenIn = (text) => String(text ?? "").split("\n").some((line) => findRefused(line.replace(/\t/g, " ").replace(/\r$/, "")).length > 0);
const capital = (text) => `${text[0].toUpperCase()}${text.slice(1)}`;
const plainLines = (text) => String(text ?? "").split("\n").map((line) => line.split("\t").map((part) => escapeRefused(part)).join("\t"));

function hiddenText(facts) {
  const spots = [["the title", [facts.title]], ["the text", [facts.body]], ["the branch name", [facts.branch]], ["a commit message", (facts.commits ?? []).map((commit) => commit.message)], ["a changed path", facts.paths ?? []]];
  return spots.filter(([, texts]) => texts.some(hiddenIn)).map(([place]) => `${capital(place)} ${HIDDEN}`);
}

const partsOf = (facts) => [
  { place: "diff", text: facts.diff ?? "" },
  ...(facts.commits ?? []).map((commit) => ({ place: "commit message", text: commit.message })),
  { place: "branch name", text: facts.branch ?? "" },
  { place: "text", text: facts.title ?? "" },
  { place: "text", text: facts.body ?? "" },
];

export async function checkContribution({ checks, facts }) {
  const lines = hiddenText(facts);
  const privates = checkPrivateStrings({ ...checks, public: [checks.noreply, facts.forkLogin].filter(Boolean) }, partsOf(facts));
  if (!privates.ok) lines.push(privateStringsReason(privates));
  if (facts.mode === "pull") lines.push(...checkCommits({ ...checks, base: facts.baseTip, head: facts.headSha }).lines);
  if (facts.mode === "pull") lines.push(...(await scanCommits({ ...checks, commits: facts.commits ?? [] })));
  return { ok: lines.length === 0, lines };
}

function writesOf(facts) {
  if (facts.mode === "issue") return ["open an issue"];
  return [...(facts.forkExists ? [] : ["create your fork"]), `push ${facts.branch}`, facts.draft ? "open a draft pull request" : "open a pull request"];
}

function contentOf(facts, writes) {
  const commits = facts.commits ?? [];
  return {
    mode: facts.mode, title: facts.title, body: facts.body, branch: facts.branch ?? null, baseTip: facts.baseTip ?? null, headSha: facts.headSha ?? null,
    forkLogin: facts.forkLogin ?? null, forkExists: facts.forkExists ?? false, draft: facts.draft ?? false,
    commits: commits.map((commit) => `${commit.sha.slice(0, 7)} ${commit.subject}`), shas: commits.map((commit) => commit.sha), messages: commits.map((commit) => commit.message),
    diffStat: facts.diffStat ?? "", diff: facts.diff ?? "", paths: facts.paths ?? [], redaction: { masked: Number(facts.redaction?.masked ?? 0) }, writes,
  };
}

function frameOf(preview) {
  const [start, , end] = previewLines({ id: preview.id, digest: preview.digest, expires_at: preview.expires_at, threads: [], steps: [], replies: [] });
  return { start, end };
}

const section = (title, items, count = items.length) => (items.length === 0 ? [] : ["", `**${title} (${count})**`, ...items]);

export function sendPreviewLines(preview) {
  const { start, end } = frameOf(preview);
  const pull = preview.mode === "pull";
  const messages = preview.messages.flatMap((message, at) => [preview.commits[at].split(" ")[0], ...plainLines(message).map((line) => `  ${line}`)]);
  return [
    start, "", `**Title:** ${plainLines(preview.title)[0]}`, "", "**Text**", ...plainLines(preview.body),
    ...(pull ? ["", `**Branch:** ${plainLines(preview.branch)[0]}`, `**Changes:** ${preview.diffStat}`] : []),
    ...section("Commits", preview.commits.map((commit) => `- ${plainLines(commit)[0]}`)),
    "", "**Checks**", `- ${NO_PRIVATE_NAME}`, ...(pull ? [`- ${COMMITS_PASS}`] : []), `- ${preview.redaction.masked} values masked.`,
    ...section("Writes", preview.writes.map((write) => `- ${write}`)),
    ...section("Changed files", preview.paths.map((path) => `- ${plainLines(path)[0]}`)),
    ...section("Commit messages", messages, preview.messages.length),
    ...(pull ? ["", "**Diff**", ...plainLines(preview.diff)] : []),
    "", end,
  ];
}

export async function contributePreview({ kit, repo, facts, checks }) {
  const checked = await checkContribution({ checks, facts });
  if (!checked.ok) return { ok: false, lines: checked.lines };
  const writes = writesOf(facts);
  const masker = kit.masker ?? currentMasker();
  const preview = await buildPreview({
    kind: SEND_KIND, touches: writes.map((ref) => ({ type: "remote", ref })), extra: contentOf(facts, writes),
    repo, session: kit.holder.holder, home: kit.home, now: kit.now(), mask: (text) => masker.mask(text),
  });
  await writePreview({ atomic: kit.atomic, home: kit.home, preview });
  return { ok: true, preview, lines: sendPreviewLines(preview) };
}

export function readSendPreview({ kit, repo, id }) {
  if (!PREVIEW_ID.test(String(id))) return { ok: false, message: `calmer: "${id}" is not a preview id` };
  const preview = readStoredPreview({ atomic: kit.atomic, home: kit.home, id });
  if (preview === null) return { ok: false, message: `calmer: there is no preview ${id}: run calmer contribute send first` };
  const verdict = verifyApply({ preview, id, now: kit.now(), repo, session: kit.holder.holder, home: kit.home });
  if (!verdict.ok) return { ok: false, message: verdict.message };
  if (preview.kind !== SEND_KIND) return { ok: false, message: `calmer: preview ${id} is not a contribution to ${UPSTREAM_SLUG}` };
  return { ok: true, preview };
}

export function previewDrift({ preview, facts, forkCreated = false }) {
  const moved = [];
  if ((facts.baseTip ?? null) !== preview.baseTip) moved.push("the upstream branch has moved");
  if ((facts.headSha ?? null) !== preview.headSha) moved.push("the branch has a new commit");
  if (JSON.stringify((facts.commits ?? []).map((commit) => commit.sha)) !== JSON.stringify(preview.shas)) moved.push("the commits are not the ones that you saw");
  if ((facts.branch ?? null) !== preview.branch) moved.push("the branch has another name");
  if ((facts.forkLogin ?? null) !== preview.forkLogin) moved.push("the fork belongs to another login");
  const forkNow = facts.forkExists ?? false;
  if (forkNow !== preview.forkExists && !(forkCreated && forkNow)) moved.push(forkNow ? "your fork exists now" : "your fork is gone");
  return moved;
}
