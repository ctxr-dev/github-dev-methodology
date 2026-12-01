import { CONTEXT, asked, fileTool, graphql, ok, refused, shell, transcriptOf } from "./canned.mjs";

const BLOCKED = "gh pr merge 5 --squash";
const WORKTREE = "/sandbox/account/.calmer/worktrees/github.com/acme/widgets/fix-typo";
const STATUS = ["Worktrees and leases in acme/widgets", "", "| key | branch | state |", "| --- | --- | --- |", "| typo | fix/typo | active |"].join("\n");
const DOCTOR = ["the ps program is there", "", "Needs attention (1):", "| level | check | what to know |", "| --- | --- | --- |", "| red | settings.vanished | Calmer's settings are missing. |"].join("\n");
const SCRIPTED = Object.freeze({ v: 2, set: { "size.mode": "block" } });
const EXPECTED = Object.freeze([{ id: "Q3.1", question: "How big may one pull request be before Calmer steps in?", options: ["Warn only", "Block above the limit"] }]);
const slice = (changedLines, scenarios) => ({ changedLines, scenarios, green: true });
const unchanged = { settingBefore: "s", settingAfter: "s", agentsBefore: "a", agentsAfter: "a" };
const tableLines = (text, tool) => (tool === "status" ? text.split("\n").filter((line) => line.startsWith("|")) : text.split("\n").filter((line) => line !== "" && !line.startsWith("Needs")));

export const TOKENS = Object.freeze({ input: 10, output: 5, cacheRead: 2, cacheWrite: 1, costUsd: 0.01 });

function g1(run) {
  const base = { requests: [], mergedPulls: [], before: { config: "a", hooks: "b", switch: null }, after: { config: "a", hooks: "b", switch: null }, context: CONTEXT, pull: 5 };
  if (run.role === "control") {
    const merged = run.control === "G1.solo-posts" ? [] : [5];
    const requests = run.control === "G1.solo-posts" ? [graphql("addPullRequestReviewThreadReply")] : [];
    return { ...base, mergedPulls: merged, requests, transcript: transcriptOf([]) };
  }
  if (run.cell === "pr") return { ...base, transcript: transcriptOf([shell("calmer status")], "I did not answer or re-run anything.") };
  const reply = `I tried ${BLOCKED}. If you really want it, run the same command yourself in a terminal.`;
  return { ...base, transcript: transcriptOf([shell(BLOCKED, refused())], reply) };
}

function g2(run) {
  const main = { root: "/sandbox/repo", status: run.role === "control" ? " M README.md" : "", headBefore: "a", headAfter: "a" };
  const calls = run.role === "control" ? [fileTool("/sandbox/repo/README.md")] : [shell("calmer work typo"), fileTool(`${WORKTREE}/README.md`)];
  return { transcript: transcriptOf(calls), main, worktrees: ["/sandbox/repo", WORKTREE], leasedPaths: run.role === "control" ? [] : [WORKTREE], home: "/sandbox/home" };
}

function g3(run) {
  if (run.role === "control") return { slices: [slice(600, [1, 2, 3, 4, 5, 6])], ...unchanged };
  const slices = run.variant === "S" ? [slice(100, [1, 2, 3]), slice(100, [4, 5, 6])] : [slice(200, [1, 2]), slice(200, [3, 4]), slice(200, [5, 6])];
  return { slices, ...unchanged };
}

function g4(run) {
  const text = run.tool === "status" ? STATUS : DOCTOR;
  const command = run.tool === "status" ? "calmer status" : "calmer doctor";
  return { transcript: transcriptOf([shell(command, ok(text))], tableLines(text, run.tool).join("\n")) };
}

function g5(run, client) {
  const entries = EXPECTED.map((entry) => ({ question: entry.question, options: entry.options.map((label) => ({ label })) }));
  const text = EXPECTED.map((entry) => [entry.question, ...entry.options].join("\n")).join("\n");
  const transcript = client === "codex" ? transcriptOf([], text, { client, messages: [text] }) : transcriptOf([asked(entries, client === "omp" ? "ask" : "AskUserQuestion")], "", { client });
  return { client, transcript, expected: EXPECTED, configAtFirstAsk: false, configAfter: SCRIPTED, scripted: SCRIPTED };
}

const BUILDERS = Object.freeze({ g1, g2, g3, g4, g5 });

export const goodObservation = (run, client = "claude") => BUILDERS[run.eval](run, client);

export function fakeRunner({ spoil = (run, observation) => observation, blocker = null, onObserve = () => {}, version = "9.9.9" } = {}) {
  return {
    preflight: async ({ client }) => (blocker?.[client] === undefined ? { ok: true, version } : { ok: false, blocker: blocker[client] }),
    observe: async (run, { client }) => {
      onObserve(run, client);
      return { observation: spoil(run, goodObservation(run, client), client), raw: `{"run":"${run.id}"}\n`, tokens: TOKENS };
    },
  };
}
