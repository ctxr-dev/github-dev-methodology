import { ARGS_TOKEN } from "./surface-table.mjs";

const GITHUB_LINE = "This command needs the GitHub tracker: when this profile has none, say so and stop.";
const EXPLICIT_LINE = "Run this only because the user asked for it by name.";
const SKILL_LINE = "Follow the `calmer` skill. Print tables, previews and doctor output exactly as Calmer printed them, and never sum them up.";
const HIDDEN_FROM_CLAUDE = ["disable-model-invocation: true", "user-invocable: false"];

const quoted = (text) => JSON.stringify(text);

export function sentence(text) {
  const trimmed = text.trim().replace(/[.]+$/, "");
  return `${trimmed.charAt(0).toUpperCase()}${trimmed.slice(1)}.`;
}

const needsGithub = (needs, fallback) => (needs === undefined ? fallback : Array.isArray(needs) ? needs.includes("github") : needs === "github");

export function resolveSurface(entry, meta = {}) {
  const words = meta.description ?? entry.description ?? meta.summary;
  const github = needsGithub(meta.needs, entry.github);
  const description = `${sentence(words)}${github ? " Needs the GitHub tracker." : ""}`;
  return { name: entry.name, description, hint: entry.hint, github, explicit: entry.explicit, steps: entry.steps };
}

function closing(surface) {
  return [SKILL_LINE, ...(surface.github ? [GITHUB_LINE] : []), ...(surface.explicit ? [EXPLICIT_LINE] : [])];
}

const withArgs = (steps, replacement) => steps.map((step) => step.replaceAll(ARGS_TOKEN, replacement));

export function claudeFile(surface) {
  const head = ["---", `description: ${quoted(surface.description)}`, `argument-hint: ${quoted(surface.hint)}`];
  if (surface.explicit) head.push("disable-model-invocation: true");
  const body = [`Run the Calmer \`${surface.name}\` command for the user. What they typed: $ARGUMENTS`, "", ...withArgs(surface.steps, "$ARGUMENTS").map((step) => `- ${step}`), "", ...closing(surface)];
  return `${[...head, "---", "", ...body].join("\n")}\n`;
}

export const codexCall = (name) => `$calmer:calmer-${name}`;

export function codexFile(surface) {
  const call = codexCall(surface.name);
  const trigger = surface.explicit ? `Use it only when the user types ${call} or asks for it by name.` : `Use it when the user types ${call}.`;
  const head = ["---", `name: calmer-${surface.name}`, `description: ${quoted(`${surface.description} ${trigger}`)}`, ...HIDDEN_FROM_CLAUDE, "---"];
  const body = [
    `# calmer-${surface.name}`,
    "",
    `The user calls this skill as \`${call}\`; a name without the \`calmer:\` prefix does not load it. What they typed after the name is the arguments.`,
    "",
    ...withArgs(surface.steps, "<arguments>").map((step) => `- ${step}`),
    "",
    ...closing(surface),
  ];
  return `${[...head, "", ...body].join("\n")}\n`;
}

export const codexPolicyFile = () => "policy:\n  allow_implicit_invocation: false\n";

export function ompEntry(surface) {
  const prompt = [`Run the Calmer \`${surface.name}\` command for the user. What they typed: ${ARGS_TOKEN}`, "", ...surface.steps.map((step) => `- ${step}`), "", ...closing(surface)].join("\n");
  return { name: `calmer-${surface.name}`, description: surface.description, argumentHint: surface.hint, explicitOnly: surface.explicit, ...(surface.name === "init" ? { dialog: "init" } : {}), prompt };
}

export function ompFile(surfaces) {
  return `${JSON.stringify({ v: 1, argsToken: ARGS_TOKEN, commands: surfaces.map(ompEntry) }, null, 2)}\n`;
}
