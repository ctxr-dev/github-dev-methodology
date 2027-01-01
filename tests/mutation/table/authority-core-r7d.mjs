const AUTHORITY = "plugins/calmer/skills/calmer/scripts/core/authority";
const CLIENT_ROW = `${AUTHORITY}/rows-ask-client.mjs`;
const ROWS_KIT = `${AUTHORITY}/rows-kit.mjs`;
const WRAPPERS = `${AUTHORITY}/wrappers.mjs`;
const UNWRAP = `${AUTHORITY}/unwrap.mjs`;
const USERS_FILE = "tests/authority/nested-client-launch-users-hook.test.mjs";
const GNU_FILE = "tests/authority/gnu-prefixed-wrappers-hook.test.mjs";

const swap = (file, find, replace) => ({ file, find, replace });
const killer = (file, test) => ({ file, test });

const USERS_HELD = killer(USERS_FILE, "R7-AU-7: a client that starts under another user or without its environment asks");
const USERS_KEPT = killer(USERS_FILE, "R7-AU-7: a client launch that keeps the user and the environment");
const GNU_TWIN = killer(GNU_FILE, "R7-AU-11: a GNU-prefixed wrapper in front of a push or a merge is judged like");
const GNU_ENV = killer(GNU_FILE, "R7-AU-11: a GNU-prefixed env keeps the environment words");
const GNU_LOADER = killer(GNU_FILE, "R7-AU-11: a loader variable behind a GNU-prefixed wrapper");

export const rows = [
  { id: "m3316-a-wrapper-that-switches-the-user-is-no-launch-switch", mutant: "M3316", defect: "a client behind sudo, doas, su, runuser or pkexec is not held, so sudo -u other claude -p x starts Claude under another user and home, with no hook settings, and passes without a question", killedBy: [USERS_HELD], edits: [swap(CLIENT_ROW, "if (switchesUser(unit, context)) return true;", "")] },
  { id: "m3317-su-is-not-a-user-switch", mutant: "M3317", defect: "su is left out of the wrappers that switch the user, so su other -c claude and su - other -c claude start Claude under another user and pass without a question", killedBy: [USERS_HELD], edits: [swap(CLIENT_ROW, '"su", "runuser"', '"runuser"')] },
  { id: "m3318-runuser-and-pkexec-are-no-user-switch", mutant: "M3318", defect: "runuser and pkexec are left out of the wrappers that switch the user, so runuser -u other -- claude and pkexec claude start Claude under another user and pass without a question", killedBy: [USERS_HELD], edits: [swap(CLIENT_ROW, '"runuser", "pkexec"', '"su"')] },
  { id: "m3319-sudo-and-doas-are-no-user-switch", mutant: "M3319", defect: "sudo and doas are left out of the wrappers that switch the user, so sudo -H claude, sudo -u other -- claude and doas claude start Claude under another user and pass without a question", killedBy: [USERS_HELD], edits: [swap(CLIENT_ROW, '"sudo", "doas", ', "")] },
  { id: "m3320-exec-with-c-keeps-the-environment", mutant: "M3320", defect: "exec -c in front of a client is not read as an environment clear, so exec -c claude -p x and exec -cl claude start Claude with no environment and pass without a question", killedBy: [USERS_HELD], edits: [swap(CLIENT_ROW, ', ["exec", EXEC_CLEARS_ENVIRONMENT]', "")] },
  { id: "m3321-the-argument-of-exec-a-is-read-as-the-clear-switch", mutant: "M3321", defect: "the letters of an exec cluster after -a are read as switches, so exec -ac claude, where c is the name that -a gives, asks as if it cleared the environment", killedBy: [USERS_KEPT], edits: [swap(CLIENT_ROW, "^-(?!-)[^a]*c/", "^-(?!-).*c/")] },
  { id: "m3322-a-variable-in-front-of-a-shell-text-is-not-a-launch-word", mutant: "M3322", defect: "a variable in front of sh -c or bash -c is not read as a word in front of the client in the text, so HOME=/tmp/x sh -c claude starts Claude with a moved home and passes without a question", killedBy: [USERS_HELD], edits: [swap(CLIENT_ROW, "[...names, ...namesBehindShells(unit, context)]", "names")] },
  { id: "m3323-the-wrappers-in-front-of-a-shell-text-are-not-walked", mutant: "M3323", defect: "the walk from a client up through its wrappers stops at the shell text, so env -i sh -c claude and sudo sh -c claude pass without a question", killedBy: [USERS_HELD], edits: [swap(ROWS_KIT, "inner.wrapper !== null || shellOf(inner) !== null", "inner.wrapper !== null")] },
  { id: "m3324-a-shell-that-reads-its-text-from-input-is-not-walked", mutant: "M3324", defect: "a shell that reads its text from a here-string or a pipe is not read as a shell text in front of a client, so env -i sh <<< claude passes without a question", killedBy: [USERS_HELD], edits: [swap(ROWS_KIT, "(?:-c|stdin)", "(?:-c)")] },
  { id: "m3325-the-command-text-of-su-is-not-a-nested-command", mutant: "M3325", defect: "the -c and --command text of su and runuser is not read as a nested command, so su -c claude other and runuser other -c claude pass without a question", killedBy: [USERS_HELD], edits: [swap(WRAPPERS, "if (found.split !== null) return { inner: [], options, split: found.split, dirs: [], unknownOption };", "")] },
  { id: "m3326-the-command-after-the-user-of-a-switch-is-not-read", mutant: "M3326", defect: "the words after -u and its user in front of runuser and pkexec are skipped as operands, so runuser -u other -- claude and pkexec --user other claude pass without a question", killedBy: [USERS_HELD], edits: [swap(WRAPPERS, "if (namesUser(found.options, spec)) return { inner: rest.slice(found.index), options, split: null, dirs: [], unknownOption };", "")] },
  { id: "m3327-a-gnu-prefixed-wrapper-keeps-its-prefixed-name", mutant: "M3327", defect: "a wrapper with the GNU prefix is recorded under its prefixed name, so genv -i claude and gnohup genv - codex are not read as env in front of a client and pass without a question", killedBy: [GNU_ENV], edits: [swap(UNWRAP, "const name = canonicalWrapper(program);", "const name = program;")] },
  { id: "m3328-gtimeout-and-genv-are-no-wrappers", mutant: "M3328", defect: "gtimeout and genv are not read as wrappers, so gtimeout 5 git push origin feat/x, genv gh pr merge 12 and genv NODE_OPTIONS=x calmer status pass with no question", killedBy: [GNU_TWIN, GNU_ENV, GNU_LOADER], edits: [swap(WRAPPERS, '["gtimeout", "timeout"], ["genv", "env"], ', "")] },
  { id: "m3329-gnohup-and-gnice-are-no-wrappers", mutant: "M3329", defect: "gnohup and gnice are not read as wrappers, so gnohup git push origin feat/x and gnice -n 5 gh pr merge 12 pass with no question", killedBy: [GNU_TWIN], edits: [swap(WRAPPERS, '["gnohup", "nohup"], ["gnice", "nice"], ', "")] },
  { id: "m3330-gstdbuf-is-no-wrapper", mutant: "M3330", defect: "gstdbuf is not read as a wrapper, so gstdbuf -oL git push origin feat/x and gstdbuf -oL gh pr merge 12 pass with no question", killedBy: [GNU_TWIN], edits: [swap(WRAPPERS, ', ["gstdbuf", "stdbuf"]', "")] },
];
