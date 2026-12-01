import { shippedGuardData } from "./guard-shipped.mjs";
import { deny } from "./reasons.mjs";
import { calmerReadings, segmentsOf, valueOf } from "./rows-kit.mjs";

const CALMER_WORDS = new Set(shippedGuardData().hookSwitches.calmerWords);

const SENTENCES = {
  calmerWord: "This call sets CALMER_GUARD, CALMER_SECRETS or CALMER_HOME for one command. Calmer takes no setting from these variables, so the call only looks like an attempt to switch Calmer off. Take the variable out and send the call again. To switch a check off for a while, use calmer config guard off.",
  secretsAllow: "Only a person can allow a value that Calmer blocked. The command is calmer secrets allow <id>, with the id from the block message.",
  denyCanary: "This is the Calmer probe, a command that exists only to be denied, so this denial is as designed and shows that the hook works. If the probe ever runs, this client no longer obeys the hook.",
};

const setsCalmerWord = (unit) => segmentsOf(unit).some((segment) => segment.vars.some((variable) => CALMER_WORDS.has(variable.name)));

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
    match: (unit) => (setsCalmerWord(unit) ? deny("calmer-word", SENTENCES.calmerWord) : null),
  },
  {
    id: "secrets-allow",
    match: (unit) => (allowsSecrets(unit) ? deny("secrets-allow", SENTENCES.secretsAllow) : null),
  },
  {
    id: "deny-canary",
    match(unit) {
      const [first] = probes(unit);
      return first === undefined ? null : deny("deny-canary", SENTENCES.denyCanary, { bare: isBare(unit, first.segment, first.command) });
    },
  },
];
