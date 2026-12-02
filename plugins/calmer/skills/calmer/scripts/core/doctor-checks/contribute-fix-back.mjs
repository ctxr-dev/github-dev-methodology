import { tokenPrefixOf } from "../doctor/environment.mjs";
import { ok, warn } from "../doctor/lines.mjs";
import { tokenClassOf } from "../init/token-line.mjs";

const ID = "contribute-fix-back.credentials";
const READY = "You can send a fix or an issue to the Calmer project.";
const START = "Ask your agent for /calmer:contribute to start.";
const NO_LOGIN = "Calmer cannot send a fix or an issue to the Calmer project: gh has no login. Log in with `gh auth login` and it can.";
const FINE_NOTE = "A fine-grained token cannot open the pull request itself, so Calmer gives you a link to open in your browser.";

const READY_LINES = Object.freeze({
  fine: `${READY} ${FINE_NOTE} ${START}`,
  classic: `${READY} ${START}`,
  unknown: `${READY} ${START}`,
});

export function doctorChecks(ports) {
  const prefix = tokenPrefixOf(ports);
  if (prefix === "") return [warn(ID, NO_LOGIN)];
  return [ok(ID, READY_LINES[tokenClassOf(prefix)])];
}
