const LITERAL_PRODUCERS = new Set(["echo", "printf"]);
const FILE_OR_DESCRIPTOR = /^<(?!<)/;

function redirectedStdin(segment) {
  for (const redirect of [...segment.redirects].reverse()) {
    if (redirect.op === "<<<") return redirect.target?.value ?? null;
    if (redirect.heredoc != null) return redirect.heredoc.body ?? null;
    if (FILE_OR_DESCRIPTOR.test(redirect.op)) return null;
  }
  return undefined;
}

function pipedStdin(segment, previous) {
  if (segment.before !== "|" && segment.before !== "|&") return undefined;
  return LITERAL_PRODUCERS.has(previous?.program?.name) ? previous.words.slice(1).map((word) => word.value).join(" ") : null;
}

export function stdinBody(segment, previous) {
  const redirected = redirectedStdin(segment);
  return redirected === undefined ? pipedStdin(segment, previous) : redirected;
}

export function carriedStdin(segment, previous, inherited) {
  const body = stdinBody(segment, previous);
  return body === undefined ? inherited : { body };
}
