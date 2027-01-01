const SECRETS = "plugins/calmer/skills/calmer/scripts/core/secrets";
const EXPAND = `${SECRETS}/carrier-variables.mjs`;
const VARS_TEST = "tests/secrets/controls/outbound-carrier-vars-r7sea.test.mjs";

const swap = (file, find, replace) => ({ file, find, replace });
const killer = (file, test) => ({ file, test });

const HOLDS_TOKEN = killer(VARS_TEST, "a variable that holds a secret inside a credential carrier is denied on every client");
const HOLDS_UNRESOLVED = killer(VARS_TEST, "a variable or a substitution that cannot be resolved inside a credential carrier is not allowed on any client");
const KEEPS_ORDINARY = killer(VARS_TEST, "ordinary calls with variables outside a credential position stay allowed on every client");

export const rows = [
  { id: "m3341-the-carrier-text-is-not-expanded", mutant: "M3341", defect: "the pieces of the credential carrier call keep their $NAME and ${NAME} references, so a variable that holds a token in the user part of a URL, in an auth option or in an assignment before a gh call is never seen by the scan", killedBy: [HOLDS_TOKEN], edits: [swap(EXPAND, "pieces: base.pieces.map((piece) => substituted(piece, env))", "pieces: base.pieces")] },
  { id: "m3342-an-unresolved-reference-is-never-held", mutant: "M3342", defect: "a reference that stays unresolved in a credential position (unknown name, default form, command substitution, backticks) is not reported, so the call is allowed", killedBy: [HOLDS_UNRESOLVED], edits: [swap(EXPAND, "const holding = parts.find((part) => LEFTOVER.test(withoutKnown(part, env)));", "const holding = undefined;")] },
  { id: "m3343-the-user-part-of-a-url-is-no-credential-position", mutant: "M3343", defect: "the user part of a URL is not a credential position, so an unknown variable in the user part of a git or curl URL is allowed", killedBy: [HOLDS_UNRESOLVED], edits: [swap(EXPAND, "const parts = userParts(line);", "const parts = [];")] },
  { id: "m3344-a-token-named-assignment-is-no-credential-position", mutant: "M3344", defect: "an assignment whose name holds token, password, secret, credential or auth is not a credential position, so an unresolved value assigned before a gh call is allowed", killedBy: [HOLDS_UNRESOLVED], edits: [swap(EXPAND, " || TOKEN_ASSIGNMENT.test(line)", "")] },
  { id: "m3345-an-auth-header-is-no-credential-position", mutant: "M3345", defect: "an authorization, cookie or token-like header is not a credential position, so an unresolved value in a gh api header is allowed", killedBy: [HOLDS_UNRESOLVED], edits: [swap(EXPAND, " || AUTH_HEADER.test(line)", "")] },
  { id: "m3346-an-npm-auth-option-is-no-credential-position", mutant: "M3346", defect: "the _authToken, _auth and _password options of npm are not credential positions, so an unresolved value in them is allowed", killedBy: [HOLDS_UNRESOLVED], edits: [swap(EXPAND, "if (PACKAGE_AUTH.test(line) || ", "if (")] },
  { id: "m3347-the-whole-url-is-the-user-part", mutant: "M3347", defect: "the whole word of a URL with a user part is the credential position and not only the user part, so an unknown variable in the path of an ssh clone URL is held", killedBy: [KEEPS_ORDINARY], edits: [swap(EXPAND, "if (end >= 0) parts.push(line.slice(start, end));", "if (end >= 0) parts.push(line);")] },
  { id: "m3348-a-known-variable-stays-a-leftover", mutant: "M3348", defect: "a variable that the hook environment knows is not removed before the leftover test, so a known harmless variable in a credential position is held as if it could not be resolved", killedBy: [KEEPS_ORDINARY], edits: [swap(EXPAND, 'const withoutKnown = (text, env) => rewrite(text, env, () => "");', "const withoutKnown = (text) => text;")] },
];
