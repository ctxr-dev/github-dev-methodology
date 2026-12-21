const URL_USERINFO = /[a-z][a-z0-9+.-]*:\/\/[^/\s?#]*@/i;
const PACKAGE_AUTH = /^(?:--)?(?:\/\/[^=\s]*:)?_(?:authToken|auth|password)(=|$)/;
const OPAQUE = /[$`]/;
const LITERAL_PRODUCERS = new Set(["echo", "printf"]);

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

const isLogin = (args) => args.includes("auth") && args.includes("login") && args.includes("--with-token");

const runsGh = (unit) => unit.call.segments.some((segment) => ghCommands(segment).some((command) => !command.speculative));

const assignmentsOf = (unit) => [...(unit.assigned ?? []), ...unit.call.segments.flatMap((segment) => segment.vars.map((variable) => variable.raw))];

function stdinBody(segment, previous) {
  for (const redirect of segment.redirects) {
    if (redirect.op === "<<<") return redirect.target?.value ?? null;
    if (redirect.op === "<<") return redirect.heredoc?.body ?? null;
    if (redirect.op === "<") return null;
  }
  if (segment.before !== "|") return undefined;
  return LITERAL_PRODUCERS.has(previous?.program?.name) ? valuesOf(previous.words.slice(1)).join(" ") : null;
}

export function credentialTexts(unit, isSend) {
  if (unit.call === null) return [];
  const found = runsGh(unit) && !isSend ? assignmentsOf(unit) : [];
  for (const segment of unit.call.segments) {
    const words = valuesOf(segment.words);
    found.push(...words.filter((word) => URL_USERINFO.test(word)), ...packageAuthTexts(words));
    for (const args of ghReadings(segment)) {
      if (args.includes("api")) found.push(args.join("\n"));
      if (isLogin(args)) found.push(unit.call.text);
    }
  }
  return found;
}

export function readsLoginTokenBlind(unit) {
  if (unit.call === null) return false;
  return unit.call.segments.some((segment, at) => {
    if (!ghReadings(segment).some(isLogin)) return false;
    const body = stdinBody(segment, unit.call.segments[at - 1]);
    return body === null || (typeof body === "string" && OPAQUE.test(body));
  });
}
