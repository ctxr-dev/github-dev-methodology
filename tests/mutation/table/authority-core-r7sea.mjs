const AUTHORITY = "plugins/calmer/skills/calmer/scripts/core/authority";
const CARRIERS = `${AUTHORITY}/credential-carriers.mjs`;
const STDIN = `${AUTHORITY}/stdin-source.mjs`;
const UNWRAP = `${AUTHORITY}/unwrap.mjs`;
const LOGIN_TEST = "tests/authority/send-login-stdin-r7sea.test.mjs";
const USERINFO_TEST = "tests/authority/send-userinfo-substitution-r7sea.test.mjs";

const swap = (file, find, replace) => ({ file, find, replace });
const killer = (file, test) => ({ file, test });

const SPELLED_SCANNED = killer(LOGIN_TEST, "a gh auth login whose token flag is spelled with a boolean value is scanned when a token is in its here-string, on every client");
const SPELLED_HELD = killer(LOGIN_TEST, "a gh auth login whose token flag is spelled with a boolean value and that reads a file is held on every client");
const WRAPPED = killer(LOGIN_TEST, "a token that reaches a login through a wrapper, a group or a pipe is denied on every client");
const BLIND = killer(LOGIN_TEST, "a login whose standard input comes from a file, a descriptor, a pipe or a wrapper's redirect is held on every client");
const QUIET = killer(LOGIN_TEST, "the same logins with no standard input or a harmless text stay allowed on every client");
const USERINFO_READ = killer(USERINFO_TEST, "a URL whose user part holds a substitution with spaces or slashes is read as a credential carrier");

export const rows = [
  { id: "m3331-a-boolean-spelling-of-the-token-flag-is-no-login", mutant: "M3331", defect: "the login test accepts only the exact word --with-token, so --with-token=true and every other boolean spelling is not a login and a token in its here-string is allowed", killedBy: [SPELLED_SCANNED, SPELLED_HELD], edits: [swap(CARRIERS, "const WITH_TOKEN = /^--with-token(?:=.*)?$/;", "const WITH_TOKEN = /^--with-token$/;")] },
  { id: "m3332-the-first-stdin-redirect-wins", mutant: "M3332", defect: "the stdin source of a call is its first redirect and not its last, so a here-string followed by a file redirect hides the file and a file followed by a here-string holds a login that reads a harmless text", killedBy: [BLIND, QUIET], edits: [swap(STDIN, "for (const redirect of [...segment.redirects].reverse())", "for (const redirect of segment.redirects)")] },
  { id: "m3333-cat-is-a-literal-producer", mutant: "M3333", defect: "cat is a producer of literal words like echo and printf, so a file piped into a login through cat is read as the word of its operand and not as an opaque source", killedBy: [BLIND], edits: [swap(STDIN, 'new Set(["echo", "printf"])', 'new Set(["echo", "printf", "cat"])')] },
  { id: "m3334-a-pipe-from-another-producer-is-no-source", mutant: "M3334", defect: "a pipe from a producer other than echo and printf leaves the stdin source undefined instead of opaque, so a login that reads the output of cat or of any other command is not held", killedBy: [BLIND], edits: [swap(STDIN, 'previous.words.slice(1).map((word) => word.value).join(" ") : null;', 'previous.words.slice(1).map((word) => word.value).join(" ") : undefined;')] },
  { id: "m3335-the-stdin-of-a-wrapper-is-not-carried", mutant: "M3335", defect: "the redirect of a wrapper or a group is not carried into the unit it unwraps, so sh -c, env, nohup, eval, a group or a subshell hides the token of its here-string and the file of its redirect from the login inside", killedBy: [WRAPPED, BLIND], edits: [swap(UNWRAP, "stdinSource: carriedStdin(segment, previous, unit.stdinSource ?? null)", "stdinSource: unit.stdinSource ?? null")] },
  { id: "m3336-exec-is-no-stdin-rerouter", mutant: "M3336", defect: "exec is not a program that reroutes the standard input of the later calls, so exec < tok.txt followed by a login is not held", killedBy: [BLIND], edits: [swap(CARRIERS, 'new Set(["}", ")", "exec"])', 'new Set(["}", ")"])')] },
  { id: "m3337-a-group-closer-is-no-stdin-rerouter", mutant: "M3337", defect: "the closer of a group or a subshell is not read as the redirect of the calls inside it, so { login; } < tok.txt and ( login ) < tok.txt are not held", killedBy: [BLIND], edits: [swap(CARRIERS, 'new Set(["}", ")", "exec"])', 'new Set(["exec"])')] },
  { id: "m3338-an-opaque-stdin-is-clear", mutant: "M3338", defect: "a login whose standard input is a file, a descriptor or a pipe from another producer is not held, because only a here-string with an expansion counts as an unprovable token source", killedBy: [BLIND, SPELLED_HELD], edits: [swap(CARRIERS, 'return body === null || (typeof body === "string" && OPAQUE.test(body));', 'return typeof body === "string" && OPAQUE.test(body);')] },
  { id: "m3339-the-here-string-of-a-login-is-not-scanned", mutant: "M3339", defect: "the body of the here-string, heredoc or echo of a login is not a credential carrier, so a literal token fed to gh auth login --with-token is allowed", killedBy: [SPELLED_SCANNED, WRAPPED], edits: [swap(CARRIERS, 'if (typeof body === "string") found.push(body);', "")] },
  { id: "m3340-a-url-user-part-ends-at-the-first-space-or-slash", mutant: "M3340", defect: "the carrier test of a URL stops at the first space, slash, question mark or hash after the scheme, so a command substitution with a space or a slash in the user part hides the at sign and the URL is not a credential carrier", killedBy: [USERINFO_READ], edits: [swap(CARRIERS, "const URL_USERINFO = /[a-z][a-z0-9+.-]*:\\/\\/.*@/i;", "const URL_USERINFO = /[a-z][a-z0-9+.-]*:\\/\\/[^/\\s?#]*@/i;")] },
];
