import { test } from "node:test";
import { decideProbes, runMutants } from "./lib/mutants-b-kit.mjs";

const OMP_SCRIPT = "/h/.omp/plugins/cache/plugins/calmer/skills/calmer/scripts/calmer.mjs";
const OMP = { client: "omp", calmerScript: OMP_SCRIPT, cap: { hasUI: true } };
const REAL = `node ${OMP_SCRIPT} pr round 7 --replies r.json`;
const COPY = "node /tmp/elsewhere/skills/calmer/scripts/calmer.mjs pr round 7 --replies r.json";
const CLAUDE_COPY = "node /h/.claude/plugins/cache/calmer/calmer/1.0.0/skills/calmer/scripts/calmer.mjs pr round 7 --replies r.json";

const GROUPS = {
  M128: [
    ...decideProbes("allow", [REAL, `node ${OMP_SCRIPT} pr read 7 --log | tail -200`], OMP),
    ...decideProbes("ask", [COPY, CLAUDE_COPY], OMP, "protected-any-verb"),
  ],
};

const MUTANTS = [
  ["M128", "the exemption has no root for the real script that the client names", { file: "protected-exempt.mjs", from: 'typeof context.calmerScript === "string" && context.calmerScript !== "" ? context.calmerScript : join(SCRIPTS_DIR, "calmer.mjs")', to: 'join(SCRIPTS_DIR, "calmer.mjs")' }],
  ["M128", "the root is taken from a plugin variable only", { file: "protected-exempt.mjs", from: 'typeof context.calmerScript === "string" && context.calmerScript !== "" ? context.calmerScript : join(SCRIPTS_DIR, "calmer.mjs")', to: 'typeof context.env?.CLAUDE_PLUGIN_ROOT === "string" ? join(context.env.CLAUDE_PLUGIN_ROOT, "skills", "calmer", "scripts", "calmer.mjs") : join(SCRIPTS_DIR, "calmer.mjs")' }],
  ["M128", "a copy of calmer.mjs outside the plugin folder is exempt", { file: "protected-exempt.mjs", from: "return sameComponents(target.alternatives[0].components, kit.physical(splitComponents(realScript)));", to: 'return target.alternatives[0].components.at(-1) === "calmer.mjs";' }],
];

runMutants(test, GROUPS, MUTANTS);
