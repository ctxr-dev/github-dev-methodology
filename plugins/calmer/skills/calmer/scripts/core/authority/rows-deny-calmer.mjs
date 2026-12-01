import { shippedGuardData } from "./guard-shipped.mjs";
import { deny } from "./reasons.mjs";
import { calmerReadings, segmentsOf, valueOf } from "./rows-kit.mjs";

const CALMER_WORDS = new Set(shippedGuardData().hookSwitches.calmerWords);

const setsCalmerWord = (unit) => segmentsOf(unit).some((segment) => segment.program !== null && segment.vars.some((variable) => CALMER_WORDS.has(variable.name)));

const pathOf = (command) => command.path.map(valueOf);

const allowsSecrets = (unit) => calmerReadings(unit).some(({ command }) => pathOf(command)[0] === "secrets" && pathOf(command)[1] === "allow");

const probes = (unit) => calmerReadings(unit).filter(({ command }) => pathOf(command)[0] === "probe");

function isBare(unit, segment, command) {
  const alone = unit.depth === 0 && !unit.call.grouped && unit.call.segments.length === 1;
  return alone && segment.vars.length === 0 && segment.redirects.length === 0 && command.path.length === 1 && command.options.length === 0 && command.operands.length === 1;
}

export const rows = [
  {
    id: "calmer-word",
    match: (unit) => (setsCalmerWord(unit) ? deny("calmer-word") : null),
  },
  {
    id: "secrets-allow",
    match: (unit) => (allowsSecrets(unit) ? deny("secrets-allow") : null),
  },
  {
    id: "deny-canary",
    match(unit) {
      const [first] = probes(unit);
      return first === undefined ? null : deny("deny-canary", { bare: isBare(unit, first.segment, first.command) });
    },
  },
];
