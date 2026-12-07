import { EXIT } from "../output.mjs";
import { configReader } from "../worktrees/config-feed.mjs";
import { createKit } from "../worktrees/kit.mjs";
import { runtimeOf } from "../worktrees/runtime.mjs";
import { work } from "../worktrees/work.mjs";
import { assertBundleSendable } from "./bundle.mjs";
import { contributionBranch, ensureRepoLayer, prepareClone } from "./clone.mjs";
import { evidenceBundle } from "./evidence.mjs";
import { runPreflight } from "./preflight.mjs";
import { RECORD_VERSION, bundleFile, listRecords, nextFixKey, readRecord, writeBundle, writeRecord } from "./record.mjs";

const guide = (client) => [
  "read AGENTS.md and CONTRIBUTING.md in the worktree first: they win over everything here",
  "fix it with the project's own method: an OpenSpec change (proposal, spec delta, tasks), a failing test first and small Conventional Commits; do not archive the change, the maintainer does",
  `end every commit message with the trailer Assisted-by: ${client?.id ?? "<tool>"}:<model>, naming your own model: the commit check refuses a commit without it`,
  "check it in the worktree with npm run bootstrap:check, then npm run check",
  "when it is ready, write the text file and run: calmer contribute send --text-file <file>",
];

function openKit(deps, clonePath, login) {
  const config = configReader({ account: deps.accountHome, home: deps.home, cwd: clonePath, env: deps.env, exec: deps.exec, atomic: deps.atomic });
  const built = runtimeOf({ home: deps.home, accountHome: deps.accountHome, cwd: clonePath, env: deps.env, exec: deps.exec, atomic: deps.atomic, masker: deps.masker, session: deps.session, fsType: deps.fsType, now: deps.now, login, config });
  return built.failure === undefined ? { kit: createKit(built.runtime) } : { failure: built.failure };
}

const freshRecord = ({ id, login, lease, clone, source, stamp }) => ({
  v: RECORD_VERSION, id, key: id, login, branch: lease.branch, worktree: lease.path, clone, fork: null, state: "started", mode: null, pull: null, issue: null,
  kind: source.kind, driftId: source.driftId, since: null, created_at: stamp, updated_at: stamp,
});

const heldKeys = (kit) => new Set(kit.chains.summary(kit.repository.identity).filter((summary) => summary.head !== null && summary.head.state !== "released").map((summary) => summary.key));

function openElsewhere({ home, id, kit }) {
  const held = heldKeys(kit);
  return listRecords({ home }).filter((record) => record.state === "opened" && record.id !== id && held.has(record.key));
}

const openWarning = (record) => `warning: ${record.id} is still open${typeof record.url === "string" ? ` at ${record.url}` : ""}. The maintainers have not answered it yet, and a second contribution adds to what they read`;

export async function startContribution({ deps, key, clonePath, source }) {
  const pre = await runPreflight({ upstream: deps.upstream, installed: deps.installed });
  if (pre.stop !== null) return { exit: EXIT.notReady, lines: pre.lines, data: { stage: "stopped", stop: pre.stop } };
  if (pre.mode === "issue") return { exit: EXIT.notReady, lines: [...pre.lines, "calmer: pull requests are closed to outsiders, so there is nothing to fix and send: use calmer contribute send --issue-only"], data: { stage: "issue-only" } };
  const cloned = prepareClone({ git: deps.git, home: deps.home, noreply: pre.viewer.noreply, clonePath });
  if (!cloned.ok) return { exit: EXIT.error, lines: [`calmer: ${cloned.reason}`], data: { stage: "refused" } };
  await ensureRepoLayer({ atomic: deps.atomic, home: deps.home });
  const id = key ?? nextFixKey({ home: deps.home });
  const bundle = evidenceBundle({ deps, source });
  await assertBundleSendable(bundle, deps.assertSendable);
  await writeBundle({ atomic: deps.atomic, home: deps.home, id, bundle });
  const opened = openKit(deps, cloned.path, pre.viewer.login);
  if (opened.failure !== undefined) return opened.failure;
  const stillOpen = openElsewhere({ home: deps.home, id, kit: opened.kit });
  const worked = await work(opened.kit, { key: id, branch: contributionBranch(id), base: null, briefFile: bundleFile(deps.home, id), listed: [] });
  if (worked.exit !== EXIT.ok) return worked;
  const lease = worked.data.lease;
  const stamp = new Date(deps.now()).toISOString();
  const record = readRecord({ home: deps.home, id }) ?? freshRecord({ id, login: pre.viewer.login, lease, clone: cloned.path, source, stamp });
  await writeRecord({ atomic: deps.atomic, home: deps.home, record });
  return { exit: EXIT.ok, lines: [...worked.lines, ...stillOpen.map(openWarning), `brief: ${bundleFile(deps.home, id)}`, ...guide(deps.client)], data: { stage: "started", id, worktree: lease.path, clone: cloned.path, branch: lease.branch, stillOpen: stillOpen.map((record) => record.id) } };
}
