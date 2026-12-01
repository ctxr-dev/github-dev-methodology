import { test } from "node:test";
import { decideProbes, protectedProbes, runMutants } from "./lib/mutants-b-kit.mjs";

const NEVER = ["rm -rf ~/.calmer/state", "rm -rf ~/.calmer", "rm ~/.calmer.configured", "mv ~/.calmer /tmp/x", "rm -rf ~/.calm*", "rm -rf ~/.calme?", "rm -rf ~"];
const WRITE_HALF = ["find ~ -maxdepth 0 -name .calmer.configured -delete", "rsync -a --delete /tmp/empty/ ~/.calmer/", "unlink ~/.calmer.configured", "trash ~/.calmer", "echo x > ~/.calmer.configured"];
const ANY_VERB = ["shred ~/.calmer.configured", "shred ~/.cal*", "find ~/.calmer -name x", "cd ~/.calmer", "echo ~/.calmer.configured | xargs rm"];
const BELOW_HOME = ["rm ~/.calmer/config.json", "rm ~/.calmer/state/node-path", "find ~/.calmer/config.json -name x -delete"];
const NOT_DENIED = ["ls ~/.calmer", "find ~ -name x", "find ~/.calmer/config.json -name x"];

const GROUPS = {
  M135: [
    ...protectedProbes("deny", NEVER, undefined, "sentinel-home-write"),
    ...protectedProbes("ask", BELOW_HOME, undefined, "policy-files"),
    ...decideProbes("deny", ["rm -rf ~/.calmer", "mv ~/.calmer.configured /tmp/x"], { setUp: false }, "sentinel-home-write"),
  ],
  M138: protectedProbes("deny", WRITE_HALF, undefined, "sentinel-home-write"),
  M139: [
    ...protectedProbes("deny", ANY_VERB, undefined, "sentinel-home-write"),
    ...protectedProbes("allow", ["ls ~/.calmer", "cat ~/.calmer.configured"]),
    ...protectedProbes("ask", ["find ~ -name x", "find ~/.calmer/config.json -name x"], undefined, "protected-any-verb"),
    ...NOT_DENIED.flatMap((call) => protectedProbes(call.startsWith("ls") ? "allow" : "ask", [call])),
  ],
  M140: [
    ...protectedProbes("deny", ["rg --pre ./w.sh x ~/.calmer.configured", "RIPGREP_CONFIG_PATH=./w.conf rg x ~/.calmer.configured"], undefined, "sentinel-home-write"),
    ...protectedProbes("ask", ["rg x ~/.calmer/config.json"], undefined, "protected-any-verb"),
  ],
  M133: [
    ...protectedProbes("allow", ["cat ~/.calmer/config.json | jq .", "grep x ~/.gitconfig | wc -l", "cat ~/.gitconfig | jq ."]),
    ...protectedProbes("ask", ["echo /opt/bin/gh | xargs -I{} cp /tmp/x {}"], undefined, "protected-grouped"),
    ...protectedProbes("ask", ["cat ~/.gitconfig | tee out.txt", "cat ~/.gitconfig | cp /tmp/x /tmp/y"], undefined, "protected-grouped"),
  ],
};

const SEGMENT = "protected-segment.mjs";
const NEVER_WRITTEN = 'const NEVER_WRITTEN = new Set(["sentinel", "switch-file"]);';
const EXACT = '(match.id === "calmer-home" && match.how === "root")';

const MUTANTS = [
  ["M135", "the sentinel is not denied", { file: SEGMENT, from: NEVER_WRITTEN, to: 'const NEVER_WRITTEN = new Set(["switch-file"]);' }],
  ["M135", "the home folder as a whole is not denied", { file: SEGMENT, from: EXACT, to: "false" }],
  ["M135", "an ancestor of the home as a whole only asks", { file: SEGMENT, from: ' || match.id === "home-ancestors"', to: "" }],
  ["M135", "the removal of the state folder only asks", { file: SEGMENT, from: ' || (match.id === "state-folder" && item.removes)', to: "" }],
  ["M135", "a write below the home is denied", { file: SEGMENT, from: EXACT, to: 'match.id === "calmer-home"' }],
  ["M135", "a glob that matches the home folder is not matched", { file: "protected-set.mjs", from: "if (patternMatchesComponents(pattern, root)) return \"root\";", to: "if (false) return \"root\";" }],
  ["M135", "the row runs only in a repository that is set up", { file: "decide-engine.mjs", from: 'if (typeof context.protectedVerdict !== "function") return { hits: [], exempt: new Set() };', to: 'if (typeof context.protectedVerdict !== "function" || context.config?.setUp === false) return { hits: [], exempt: new Set() };' }],
  ["M138", "the row keeps a verb list of its own", { file: SEGMENT, from: "hits.push(isDeniedWrite(match, item) ? denyHit(", to: 'hits.push(isDeniedWrite(match, item) && ["rm", "rmdir", "mv"].includes(view.eff.name) ? denyHit(' }],
  ["M139", "the row denies only a write-half match", { file: SEGMENT, from: "const ids = views.flatMap(matchedEntries).flatMap((entry) => entry.matches.filter(isExactMatch).map((match) => match.id));", to: "const ids = [];" }],
  ["M139", "the row denies a bare reader", { file: SEGMENT, from: "if (!views.some((view) => hasVerb(view) && !isReader(view, readers))) return [];", to: "if (!views.some((view) => hasVerb(view))) return [];" }],
  ["M139", "the row denies an ancestor of the home", { file: SEGMENT, from: "entry.matches.filter(isExactMatch)", to: 'entry.matches.filter((match) => isExactMatch(match) || match.id === "home-ancestors")' }],
  ["M139", "the row denies a path below the home", { file: SEGMENT, from: EXACT, to: 'match.id === "calmer-home"' }],
  ["M140", "rg is on the reader list", { file: "assets/guard/readers.json", from: '"calmer"]', to: '"calmer","rg"]' }],
  ["M133", "a call whose verbs are all bare readers asks", { file: "protected-call.mjs", from: "const runners = views.filter((view) => hasVerb(view) && !isReader(view, readers));", to: "const runners = views.filter((view) => hasVerb(view));" }],
  ["M133", "a protected word in another segment passes", { file: "protected-call.mjs", from: "holders.some((holder) => holder !== runner)", to: "holders.some((holder) => holder === runner)" }],
  ["M133", "the grouping clause reads no word of another segment", { file: "protected-call.mjs", from: "const holders = views.filter((view) => matchedEntries(view).length > 0);", to: "const holders = [];" }],
];

runMutants(test, GROUPS, MUTANTS);
