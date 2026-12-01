import { readFileSync } from "node:fs";

const DEFAULT_COMMANDS = new URL("../commands/omp.json", import.meta.url);
const NUMBERED_LIST_LINE = "There is no form dialog in this session: put the questions as a numbered list and mark the safe default of each.";
const INIT_LAYERS = Object.freeze(["global", "org", "repo"]);
const DIALOGS = Object.freeze({
  init: {
    title: "Calmer init",
    fields: [{ name: "layer", type: "select", label: "Where do the settings apply?", options: INIT_LAYERS, default: "repo" }],
    flags: (data) => (INIT_LAYERS.includes(data?.layer) ? ["--layer", data.layer] : []),
  },
});

const usable = (ctx, dialog) => dialog !== undefined && ctx?.hasUI === true && typeof ctx.ui?.formDialog === "function";
const typed = (args) => String(args ?? "").trim();
const promptOf = (command, template, args, extra) => [command.prompt.replaceAll(template, () => args), ...extra].join("\n\n");

function notify(ctx, message) {
  try {
    if (typeof ctx?.ui?.notify === "function") ctx.ui.notify(message, "info");
  } catch {
    return;
  }
}

async function askDialog(dialog, ctx) {
  try {
    const answer = await ctx.ui.formDialog({ title: dialog.title, fields: dialog.fields });
    return answer === undefined || answer === null ? { cancelled: true } : { flags: dialog.flags(answer.data) };
  } catch {
    return null;
  }
}

function handlerOf(pi, command, template) {
  const dialog = DIALOGS[command.dialog];
  return async (args, ctx) => {
    const given = typed(args);
    if (!usable(ctx, dialog)) return pi.sendUserMessage(promptOf(command, template, given, dialog === undefined ? [] : [NUMBERED_LIST_LINE]));
    const asked = await askDialog(dialog, ctx);
    if (asked === null) return pi.sendUserMessage(promptOf(command, template, given, [NUMBERED_LIST_LINE]));
    if (asked.cancelled === true) return notify(ctx, `${command.name} was cancelled`);
    const flags = given.includes("--layer") ? [] : asked.flags;
    return pi.sendUserMessage(promptOf(command, template, [given, ...flags].filter((part) => part !== "").join(" "), []));
  };
}

export function registerSlashCommands(pi, { commandsUrl = DEFAULT_COMMANDS } = {}) {
  if (typeof pi?.registerCommand !== "function") return [];
  const table = JSON.parse(readFileSync(commandsUrl, "utf8"));
  const names = [];
  for (const command of table.commands) {
    pi.registerCommand(command.name, { description: command.description, handler: handlerOf(pi, command, table.argsToken) });
    names.push(command.name);
  }
  return names;
}
