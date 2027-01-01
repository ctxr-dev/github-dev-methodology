import { hasOption } from "./options.mjs";
import { canonicalWrapper } from "./wrappers.mjs";

export const valueOf = (word) => (typeof word === "string" ? word : word.value);

export const segmentsOf = (unit) => (unit.call === null ? [] : unit.call.segments);

const readingsOf = (unit, tool) => segmentsOf(unit).flatMap((segment) => segment.commands.filter((command) => command.tool === tool).map((command) => ({ segment, command })));

export const everyGitReading = (unit) => readingsOf(unit, "git");
export const gitReadings = (unit) => everyGitReading(unit).filter(({ command }) => command.speculative !== true || command.known || command.builtin);
export const ghReadings = (unit) => readingsOf(unit, "gh").filter(({ command }) => command.speculative !== true || (command.path.length > 0 && !command.unknownVerb && !command.topLevelUnknown));
export const calmerReadings = (unit, { speculative = false } = {}) => readingsOf(unit, "calmer").filter(({ command }) => speculative || command.speculative !== true);

export const hasNamed = (command, ...names) => hasOption(command.options, ...names);

function* linksWhile(unit, context, continues) {
  let child = unit;
  while (continues(child)) {
    const parent = context.units?.[child.parent];
    yield { child, parent };
    if (parent === undefined) return;
    child = parent;
  }
}

const shellOf = (unit) => (unit.wrapper === null ? /^(\S+) (?:-c|stdin)$/.exec(String(unit.via))?.[1] ?? null : null);

const wrapperLinks = (unit, context) => linksWhile(unit, context, (child) => child.wrapper !== null);

export function varsInFront(unit, segment, context) {
  const vars = [...segment.vars];
  for (const { child, parent } of wrapperLinks(unit, context)) {
    if (parent === undefined) continue;
    for (const outer of segmentsOf(parent)) if (canonicalWrapper(outer.program?.name) === child.wrapper.name) vars.push(...outer.vars);
  }
  return vars;
}

export const envOptionsInFront = (unit, context) => [...wrapperLinks(unit, context)].filter(({ child }) => child.wrapper.name === "env").flatMap(({ child }) => child.wrapper.options);

export function* launchFronts(unit, context) {
  for (const { child, parent } of linksWhile(unit, context, (inner) => inner.wrapper !== null || shellOf(inner) !== null)) {
    const shell = child.wrapper === null;
    const name = shell ? shellOf(child) : child.wrapper.name;
    const outers = parent === undefined ? [] : segmentsOf(parent).filter((outer) => canonicalWrapper(outer.program?.name) === name);
    yield { name, shell, options: child.wrapper?.options ?? [], vars: outers.flatMap((outer) => outer.vars) };
  }
}

export function shellVarsInFront(unit, context) {
  const vars = [];
  let behindShell = false;
  for (const front of launchFronts(unit, context)) {
    behindShell ||= front.shell;
    if (behindShell) vars.push(...front.vars);
  }
  return vars;
}

export const exportedVars = (unit) => segmentsOf(unit).flatMap((segment) => segment.vars.filter((variable) => variable.origin === "export"));

export const positionals = (segment) => segment.words.slice(1).map(valueOf).filter((text) => !text.startsWith("-"));

export const wordsOf = (segment) => segment.words.map(valueOf);

export const programSegments = (unit, name) => segmentsOf(unit).filter((segment) => segment.program !== null && segment.program.name === name);

export const hasAliasChild = (unit, context) => (context.units ?? []).some((other) => other.parent === unit.id && String(other.via).startsWith("git alias"));
