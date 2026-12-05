const SCRIPTS = "plugins/calmer/skills/calmer/scripts";
const TREE = `${SCRIPTS}/providers/github/validate.mjs`;
const COMMAND = `${SCRIPTS}/commands/validate.mjs`;
const UNTRUSTED = `${SCRIPTS}/core/acceptance/untrusted.mjs`;

const swap = (file, find, replace) => ({ file, find, replace });
const validate = (part) => ({ file: "tests/work-items/validate.test.mjs", test: part });
const command = (part) => ({ file: "tests/work-items/commands.test.mjs", test: part });

const verify = (part) => ({ file: "tests/work-items/untrusted.test.mjs", test: part });

const BY_INITIATIVE = validate("a profile without an Initiative level caps depth at depthCapWithoutInitiative and one with it at depthCap");
const CAP_FIELDS = validate("the depth caps come from the profile fields");
const SIZE_FIELDS = validate("the child sizes come from the profile and not from a built-in number");
const CRLF_LINES = verify("a body written in the web UI with CRLF line ends yields the same VERIFY lines as one with LF");
const LINE_AGREES = verify("isVerifyLine agrees with verifyLines on every kind of line");

const COMMAND_CAPS = command("validate tree reads the depth cap of the active profile: three levels without Initiative, four with it");
const NO_SIZES = command("validate tree reads a profile that has no tree sizes as not using the tracker");

export const rows = [
  { id: "m610-depth-cap-ignores-initiative", mutant: "M610", defect: "every profile takes the depth cap of a profile with Initiative, so a tree of four levels passes under scrum, solo and oss-tracking", killedBy: [BY_INITIATIVE, COMMAND_CAPS], edits: [swap(TREE, "profile.levels.includes(INITIATIVE) ? profile.sizes.depthCap : profile.sizes.depthCapWithoutInitiative", "profile.sizes.depthCap")] },
  { id: "m610-depth-cap-built-in", mutant: "M610", defect: "the depth cap is a built-in number and not the profile field", killedBy: [CAP_FIELDS], edits: [swap(TREE, "depthCap: profile.levels.includes(INITIATIVE) ? profile.sizes.depthCap : profile.sizes.depthCapWithoutInitiative", "depthCap: profile.levels.includes(INITIATIVE) ? 4 : 3")] },
  { id: "m611-fail-size-built-in", mutant: "M611", defect: "the fail size of children is a built-in 90 and not the profile field", killedBy: [SIZE_FIELDS], edits: [swap(TREE, "kids.length >= sizes.fail", "kids.length >= 90")] },
  { id: "m611-warn-size-built-in", mutant: "M611", defect: "the warn size of children is a built-in 25 and not the profile field", killedBy: [SIZE_FIELDS], edits: [swap(TREE, "kids.length > sizes.warn", "kids.length > 25")] },
  { id: "m612-command-reads-another-profile", mutant: "M612", defect: "validate tree reads the flow profile whatever the active profile is", killedBy: [COMMAND_CAPS], edits: [swap(COMMAND, "profiles.get(ctx.profile)", 'profiles.get("flow")')] },
  { id: "m612-no-sizes-is-checked", mutant: "M612", defect: "a profile without tree sizes is handed to the tree check", killedBy: [NO_SIZES], edits: [swap(COMMAND, "profile === undefined || profile.sizes === null ? undefined : profile", "profile")] },
  { id: "m852-verify-line-stops-at-a-line-break-character", mutant: "M852", defect: "the VERIFY line pattern reads the rest of the line with a dot, so a VERIFY line that holds a carriage return or a line separator is not seen as a VERIFY line", killedBy: [LINE_AGREES], edits: [swap(UNTRUSTED, "VERIFY:\\s*([\\s\\S]*)$/;", "VERIFY:\\s*(.*)$/;")] },
  { id: "m852-verify-line-needs-the-bullet", mutant: "M852", defect: "the VERIFY line pattern drops the optional bullet, so a bulleted VERIFY line is not seen as one", killedBy: [LINE_AGREES, CRLF_LINES], edits: [swap(UNTRUSTED, "^\\s*(?:[-*]\\s+)?(?:", "^\\s*(?:")] }
];
