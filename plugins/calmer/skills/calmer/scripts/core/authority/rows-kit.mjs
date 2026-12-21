import { hasOption } from "./options.mjs";

export const valueOf = (word) => (typeof word === "string" ? word : word.value);

export const segmentsOf = (unit) => (unit.call === null ? [] : unit.call.segments);

const readingsOf = (unit, tool) => segmentsOf(unit).flatMap((segment) => segment.commands.filter((command) => command.tool === tool).map((command) => ({ segment, command })));

export const everyGitReading = (unit) => readingsOf(unit, "git");
export const gitReadings = (unit) => everyGitReading(unit).filter(({ command }) => command.speculative !== true || command.known || command.builtin);
export const ghReadings = (unit) => readingsOf(unit, "gh").filter(({ command }) => command.speculative !== true || (command.path.length > 0 && !command.unknownVerb && !command.topLevelUnknown));
export const calmerReadings = (unit, { speculative = false } = {}) => readingsOf(unit, "calmer").filter(({ command }) => speculative || command.speculative !== true);

export const hasNamed = (command, ...names) => hasOption(command.options, ...names);

function* wrapperLinks(unit, context) {
  let child = unit;
  while (child.wrapper !== null) {
    const parent = context.units?.[child.parent];
    yield { child, parent };
    if (parent === undefined) return;
    child = parent;
  }
}

export function varsInFront(unit, segment, context) {
  const vars = [...segment.vars];
  for (const { child, parent } of wrapperLinks(unit, context)) {
    if (parent === undefined) continue;
    for (const outer of segmentsOf(parent)) if (outer.program?.name === child.wrapper.name) vars.push(...outer.vars);
  }
  return vars;
}

export const envOptionsInFront = (unit, context) => [...wrapperLinks(unit, context)].filter(({ child }) => child.wrapper.name === "env").flatMap(({ child }) => child.wrapper.options);

export const exportedVars = (unit) => segmentsOf(unit).flatMap((segment) => segment.vars.filter((variable) => variable.origin === "export"));

export function withDescendants(unit, context) {
  const family = [unit];
  for (const other of context.units ?? []) if (family.some((member) => member.id === other.parent) && !family.includes(other)) family.push(other);
  return family;
}

export const positionals = (segment) => segment.words.slice(1).map(valueOf).filter((text) => !text.startsWith("-"));

export const wordsOf = (segment) => segment.words.map(valueOf);

export const programSegments = (unit, name) => segmentsOf(unit).filter((segment) => segment.program !== null && segment.program.name === name);

export const hasAliasChild = (unit, context) => (context.units ?? []).some((other) => other.parent === unit.id && String(other.via).startsWith("git alias"));
