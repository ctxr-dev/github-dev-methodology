import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { productForms } from "../../core/prose-claims/forms.mjs";
import { proseProblems } from "../../core/prose-claims/gate.mjs";
import { EVERYDAY, MAINTENANCE } from "../help.mjs";

const PLUGIN = "plugins/calmer";
const SKILL = `${PLUGIN}/skills/calmer`;
const CLIENTS = Object.freeze(["claude", "omp", "codex"]);
const HELPER_AGENTS = Object.freeze(["explorer", "plan-reviewer", "implementation-auditor"]);
const REAL_FS = Object.freeze({ exists: existsSync, read: (path) => readFileSync(path, "utf8"), list: (path) => (existsSync(path) ? readdirSync(path) : []) });

const firstWord = (name) => name.split("-")[0];

function generatedProblems({ root, generated, fsx }) {
  return [...generated].flatMap(([path, text]) => {
    if (!fsx.exists(join(root, path))) return [`${path} is missing: run npm run gen`];
    return fsx.read(join(root, path)) === text ? [] : [`${path} differs from what the generator writes: run npm run gen`];
  });
}

function uncoveredProblems({ metas, userCommands, exempt, declaresAll }) {
  const problems = [];
  for (const [name, meta] of metas) {
    if (userCommands.includes(firstWord(name)) || exempt.includes(name) || meta.surfaces === "none" || meta.hidden === true || declaresAll(meta.surfaces)) continue;
    const have = Array.isArray(meta.surfaces) ? meta.surfaces : [];
    problems.push(`the command ${name} lacks the ${CLIENTS.filter((client) => !have.includes(client)).join(", ")} surface and its meta does not say surfaces: none`);
  }
  return problems;
}

function noSurfaceProblems({ root, words, fsx }) {
  const paths = words.flatMap((word) => [`${PLUGIN}/commands/${word}.md`, `${PLUGIN}/skills/calmer-${word}`]);
  return paths.filter((path) => fsx.exists(join(root, path))).map((path) => `${path} exists, but this command has no surface`);
}

function folderProblems({ root, surfaced, fsx }) {
  const plugin = join(root, PLUGIN);
  const stray = fsx.list(plugin).filter((name) => name !== "skills" && /skill/i.test(name)).map((name) => `${PLUGIN}/${name} is a second skills folder; every Codex skill sits in ${PLUGIN}/skills`);
  const codexSkills = fsx.exists(join(plugin, "codex", "skills")) ? [`${PLUGIN}/codex/skills is a second skills folder; every Codex skill sits in ${PLUGIN}/skills`] : [];
  const allowed = new Set(["calmer", ...surfaced.map((name) => `calmer-${name}`)]);
  const unknown = fsx.list(join(plugin, "skills")).filter((name) => !allowed.has(name)).map((name) => `${PLUGIN}/skills/${name} is not the skill or a surface of a command`);
  const agents = fsx.list(join(plugin, "agents")).filter((name) => HELPER_AGENTS.some((agent) => name.startsWith(agent))).map((name) => `${PLUGIN}/agents/${name} is a helper subagent, and v2.0.0 ships none`);
  return [...stray, ...codexSkills, ...unknown, ...agents];
}

export function surfaceProblems({ root, generated, metas, userCommands, exempt, noSurfaceWords, declaresAll, fsx = REAL_FS }) {
  const surfaced = userCommands.concat([...metas].filter(([name, meta]) => !userCommands.includes(name) && declaresAll(meta.surfaces)).map(([name]) => name));
  return [
    ...generatedProblems({ root, generated, fsx }),
    ...uncoveredProblems({ metas, userCommands, exempt, declaresAll }),
    ...noSurfaceProblems({ root, words: noSurfaceWords, fsx }),
    ...folderProblems({ root, surfaced, fsx }),
  ];
}

async function toolingOf(root) {
  const load = (path) => import(pathToFileURL(join(root, path)).href);
  return { generator: await load("tests/tools/gen/surfaces.mjs"), table: await load("tests/surfaces/lib/surface-table.mjs") };
}

async function surfacesCheck(root) {
  const { generator, table } = await toolingOf(root);
  const noSurfaceWords = table.NO_SURFACE.map((name) => name.replaceAll(" ", "-"));
  return surfaceProblems({
    root,
    generated: await generator.generate(root),
    metas: await generator.commandMetas(root),
    userCommands: [...table.USER_COMMANDS],
    exempt: [...table.CLI_ONLY_FILES, ...noSurfaceWords],
    noSurfaceWords,
    declaresAll: generator.declaresAllClients,
  });
}

function proseCheck(root) {
  const skillDir = join(root, SKILL);
  const forms = productForms({ commandsDir: join(skillDir, "scripts/commands"), everyday: EVERYDAY, maintenance: MAINTENANCE, extra: ["help", "split"] });
  return proseProblems({ skillDir, forms, everyday: EVERYDAY, maintenance: MAINTENANCE });
}

export const checks = [
  { name: "skill prose", run: async (root) => proseCheck(root) },
  { name: "skill surfaces", run: surfacesCheck },
];
