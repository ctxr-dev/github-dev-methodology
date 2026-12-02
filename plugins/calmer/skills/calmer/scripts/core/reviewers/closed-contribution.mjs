import { readFileSync } from "node:fs";
import { UPSTREAM, listRecords } from "../contribute/record.mjs";
import { EXIT } from "../output.mjs";
import { openKit } from "../worktrees/command.mjs";
import { runtimeOf } from "../worktrees/runtime.mjs";
import { release } from "../worktrees/work.mjs";

const COPY_FILE = new URL("../../../assets/contribute/copy.json", import.meta.url);

const sameRepo = (identity) => ["host", "owner", "repo"].every((part) => String(identity?.[part]).toLowerCase() === UPSTREAM[part].toLowerCase());

export const closedWords = () => JSON.parse(readFileSync(COPY_FILE, "utf8")).texts["CT-CLOSED"];

const closedVerdict = (snapshot) => ({ verdict: "done", event: "closed", reason: "closed", needs_you: false, since: snapshot.updatedAt, who: [], outcomes: [], exit: EXIT.ok });

function homeOf(ctx) {
  const built = runtimeOf(ctx);
  return built.failure === undefined && typeof built.runtime.home === "string" ? built.runtime.home : null;
}

async function releaseThrough(ctx, key) {
  const opened = openKit(ctx);
  return opened.failure ?? release(opened.kit, { key });
}

export function contributionWatchOf({ ctx, ref, releaseKey = (key) => releaseThrough(ctx, key) }) {
  if (!sameRepo(ref) || !sameRepo(ctx.identity)) return null;
  const home = homeOf(ctx);
  const record = home === null ? undefined : listRecords({ home }).find((entry) => entry.pull === ref.number);
  if (record === undefined) return null;
  const isClosed = async () => {
    try {
      return (await ctx.changeHost.queue(ref))?.state === "closed";
    } catch {
      return false;
    }
  };
  const end = async ({ words }) => {
    const released = await releaseKey(record.key);
    const told = words ? [closedWords()] : [];
    return { exit: released.exit, lines: released.exit === EXIT.ok ? told : [...told, ...released.lines] };
  };
  return Object.freeze({ isClosed, verdict: closedVerdict, end });
}
