import { stdinBody } from "./stdin-source.mjs";

const URL_USERINFO = /[a-z][a-z0-9+.-]*:\/\/[^/\s?#]*@/i;
const PACKAGE_AUTH = /^(?:--)?(?:\/\/[^=\s]*:)?_(?:authToken|auth|password)(=|$)/;
const OPAQUE = /[$`]/;
const WITH_TOKEN = /^--with-token(?:=.*)?$/;
const REROUTERS = new Set(["}", ")", "exec"]);

const valuesOf = (words) => words.map((word) => word.value);

function packageAuthTexts(words) {
  const found = [];
  words.forEach((word, at) => {
    const match = PACKAGE_AUTH.exec(word);
    if (match !== null) found.push(match[1] === "=" ? word : `${word} ${words[at + 1] ?? ""}`);
  });
  return found;
}

const ghCommands = (segment) => segment.commands.filter((command) => command.tool === "gh");

const ghReadings = (segment) => ghCommands(segment).map((command) => valuesOf(command.args));

function isLogin(command) {
  const args = valuesOf(command.args);
  return args.includes("auth") && args.includes("login") && (args.some((arg) => WITH_TOKEN.test(arg)) || command.args.some((word) => word.expands));
}

const holdsLogin = (segment) => ghCommands(segment).some(isLogin);

const runsGh = (unit) => unit.call.segments.some((segment) => ghCommands(segment).some((command) => !command.speculative));

const assignmentsOf = (unit) => [...(unit.assigned ?? []), ...unit.call.segments.flatMap((segment) => segment.vars.map((variable) => variable.raw))];

const reroutesStdin = (segment) => (segment.program === null || REROUTERS.has(segment.program.name)) && stdinBody(segment, null) !== undefined;

function loginBody(unit, at) {
  const { segments } = unit.call;
  const own = stdinBody(segments[at], segments[at - 1]);
  if (own !== undefined) return own;
  const rerouter = segments.findLast(reroutesStdin);
  if (rerouter !== undefined) return stdinBody(rerouter, null);
  if (segments[at].before === "(" && at > 0) return null;
  return unit.stdinSource?.body;
}

export function credentialTexts(unit, isSend) {
  if (unit.call === null) return [];
  const found = runsGh(unit) && !isSend ? assignmentsOf(unit) : [];
  unit.call.segments.forEach((segment, at) => {
    const words = valuesOf(segment.words);
    found.push(...words.filter((word) => URL_USERINFO.test(word)), ...packageAuthTexts(words));
    for (const args of ghReadings(segment)) if (args.includes("api")) found.push(args.join("\n"));
    if (!holdsLogin(segment)) return;
    found.push(unit.call.text);
    const body = loginBody(unit, at);
    if (typeof body === "string") found.push(body);
  });
  return found;
}

export function readsLoginTokenBlind(unit) {
  if (unit.call === null) return false;
  return unit.call.segments.some((segment, at) => {
    if (!holdsLogin(segment)) return false;
    const body = loginBody(unit, at);
    return body === null || (typeof body === "string" && OPAQUE.test(body));
  });
}
