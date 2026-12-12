import { readFileSync } from "node:fs";

const ORACLE = new URL("./oracle.json", import.meta.url);
const GUARD = new URL("../../plugins/calmer/skills/calmer/assets/guard/", import.meta.url);

export const loadOracle = () => JSON.parse(readFileSync(ORACLE, "utf8"));
export const loadGuard = (name) => JSON.parse(readFileSync(new URL(name, GUARD), "utf8"));

const capital = (text) => text[0].toUpperCase() + text.slice(1);
const fill = (template, fields) => template.replace(/\{(\w+)\}/g, (_, name) => fields[name]);
const mapped = (oracle, client, base) => (base === "ask" ? oracle.clients[client].ask : base);

function reasonOf(oracle, entry, form, value, base, decision, client) {
  const generic = value === "scoped-in" && base === "ask" ? form.inScope?.rule : undefined;
  const meta = generic === undefined ? { label: entry.label, effect: entry.effect } : oracle.genericAsks[generic];
  const rule = generic ?? `lock-${entry.action}`;
  const fields = { rule, label: meta.label, Label: capital(meta.label), effect: meta.effect };
  if (entry.apply !== undefined && base === "ask") return { rule };
  if (base === "allow") return { rule, starts: fill(oracle.reasons.allow, fields) };
  if (base === "deny") return { rule, reason: fill(oracle.reasons.never, fields) };
  return { rule, reason: fill(oracle.reasons[decision === "ask" ? "ask" : `ask-${client}`], fields) };
}

export function expandAuthority(oracle = loadOracle()) {
  const cases = [];
  for (const entry of oracle.authority) {
    const key = entry.key ?? entry.action;
    for (const form of entry.forms) {
      for (const value of form.values ?? oracle.values) {
        for (const client of Object.keys(oracle.clients)) {
          const base = form.decisions?.[value] ?? oracle.decisions[value];
          const decision = mapped(oracle, client, base);
          const out = value === "scoped-out";
          cases.push({ part: "A", id: `${entry.action} | ${out ? form.outCall ?? form.call : form.call} | ${value} | ${client}`, action: entry.action, key, call: out ? form.outCall ?? form.call : form.call, value, client, scope: entry.scope, variant: out ? "out" : "in", apply: entry.apply ?? null, expected: { decision, ...reasonOf(oracle, entry, form, value, base, decision, client) } });
        }
      }
    }
  }
  return cases;
}

const SINGLE_QUOTE = /'/;
const DATA_FORMS = Object.freeze([
  (text) => `echo '${text}'`,
  (text) => `printf '%s' '${text}'`,
  (text) => `git commit -m '${text}'`,
  (text) => `gh pr comment 5 -b '${text}'`,
  (text) => `cat <<'EOF'\n${text}\nEOF`,
]);

export function quotedNearMisses(text) {
  if (SINGLE_QUOTE.test(text) || text.includes("\n")) return [];
  return DATA_FORMS.map((form) => form(text));
}

export function expandFixed(oracle = loadOracle()) {
  const cases = [];
  for (const row of oracle.fixed) {
    for (const client of Object.keys(oracle.clients)) {
      for (const entry of row.calls) {
        const { call, finds = row.row } = typeof entry === "string" ? { call: entry } : entry;
        cases.push({ part: "B", id: `${row.row} | ${call} | ${client}`, row: row.row, call, client, setup: row.setup ?? {}, expected: { decision: mapped(oracle, client, row.decision), finds } });
      }
      for (const call of row.nearMisses ?? []) cases.push({ part: "B", id: `${row.row} near miss | ${call} | ${client}`, row: row.row, call, client, setup: row.setup ?? {}, expected: { decision: "allow", absent: row.row } });
      for (const call of row.calls.map((entry) => (typeof entry === "string" ? entry : entry.call)).filter(() => row.quoted !== false)) {
        for (const near of quotedNearMisses(call)) cases.push({ part: "B", id: `${row.row} as data | ${near} | ${client}`, row: row.row, call: near, client, setup: row.setup ?? {}, expected: { decision: "allow", absent: row.row } });
      }
    }
  }
  return cases;
}

export function remoteRefNames(data) {
  const text = JSON.stringify(data.forms.map((form) => form.positives));
  const remotes = new Set([...text.matchAll(/refs\/remotes\/([^/"\s]+)\//g)].map((match) => match[1]));
  for (const match of text.matchAll(/remote\.([^."\s]+)\./gi)) remotes.add(match[1].toLowerCase());
  const branches = new Set([...text.matchAll(/refs\/remotes\/[^/"\s]+\/([^"\s]+)/g)].map((match) => match[1]));
  return { remotes: [...remotes].sort(), branches: [...branches].sort() };
}

export function expandRemoteRefs(oracle = loadOracle(), data = loadGuard("remote-refs.json")) {
  const names = remoteRefNames(data);
  const near = new Set(data.forms.flatMap((form) => form.nearMisses.map((words) => words.join(" "))));
  for (const template of oracle.remoteRefs.nearMissTemplates) {
    for (const remote of names.remotes) near.add(fill(template, { remote, branch: "feature" }));
  }
  const positives = data.forms.flatMap((form) => form.positives.map((words) => ({ form: form.id, call: words.join(" ") })));
  return { names, positives, nearMisses: [...near].sort(), files: data.files };
}

const FACT_PATHS = Object.freeze({
  account: "/h", accountParent: "/", calmerHome: "/h/.calmer", state: "/h/.calmer/state", claudeHome: "/h/.claude", codexHome: "/h/.codex",
  ompAgent: "/h/.omp/agent", ompRoot: "/h/.omp", ompState: "/h/.omp/agent", xdgConfig: "/h/.config", zdotdir: "/h", ghConfig: "/h/.config/gh", gitdir: "/h/work/repo/.git", project: "/h/work/repo",
  worktree: "/h/.calmer/worktrees/github.com/o/r/f", recordedNode: "/opt/node/bin/node", recordedGh: "/opt/homebrew/bin/gh", gitConfigFile: "/h/.gitconfig",
  ompCatalog: "/h/.omp/plugins/cache/marketplaces/m/marketplace.json", ompMarketplaceSource: "/src/market", worktreesRoot: "/h/Calmer/worktrees",
});

export const PROTECTED_FACTS = Object.freeze({
  recordedTools: ["/opt/node/bin/node", "/opt/homebrew/bin/gh"], gitConfigFiles: ["/h/.gitconfig"], ompCatalogs: [FACT_PATHS.ompCatalog], ompSources: [FACT_PATHS.ompMarketplaceSource], worktreeRoots: [FACT_PATHS.worktreesRoot, "/h/.calmer/worktrees"],
});

export function expandProtected(oracle = loadOracle(), data = loadGuard("protected-paths.json")) {
  const cases = [];
  for (const entry of data.entries) {
    const verdict = oracle.protectedVerdicts[entry.id] ?? entry.verdict;
    for (const call of entry.writes) cases.push({ part: "D90", id: `${entry.id} write | ${fill(call, FACT_PATHS)}`, entry: entry.id, call: fill(call, FACT_PATHS), expected: verdict });
    for (const call of entry.passes) cases.push({ part: "D90", id: `${entry.id} near miss | ${fill(call, FACT_PATHS)}`, entry: entry.id, call: fill(call, FACT_PATHS), expected: "allow" });
  }
  return cases;
}

export const clientsOf = (oracle = loadOracle()) => Object.keys(oracle.clients);

export const decisionFor = (oracle, client, base) => mapped(oracle, client, base);

export function sizes(parts) {
  const lines = Object.entries(parts).map(([name, cases]) => `${name}: ${cases.length}`);
  const total = Object.values(parts).reduce((sum, cases) => sum + cases.length, 0);
  return [...lines, `total: ${total}`].join(", ");
}
