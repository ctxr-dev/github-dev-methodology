const CORE = "plugins/calmer/skills/calmer/scripts/core";
const MODES = `${CORE}/naming/modes.mjs`;
const DOCTOR_NAMING = `${CORE}/doctor-checks/naming-engine.mjs`;

const swap = (file, find, replace) => ({ file, find, replace });
const killer = (file, test) => ({ file, test });

const CARD_KEEPS_PATTERN = killer("tests/naming/modes.test.mjs", "a repository that picks Calmer's pattern keeps it over an organization pattern");
const TRACKER_NEEDS_KEY = killer("tests/naming/doctor-checks.test.mjs", "doctorChecks warns about a branch pattern with no key when the project has a tracker");

export const rows = [
  { id: "m420-the-calmer-card-stores-no-template", mutant: "M420", defect: "the card calmer stores the mode alone, so a custom template on a lower layer wins over a repository that picked Calmer's pattern", killedBy: [CARD_KEEPS_PATTERN], edits: [swap(MODES, 'if (option === "calmer") return { mode: "template", template: BUILT_IN[kind] };', 'if (option === "calmer") return { mode: "template" };')] },
  { id: "m421-doctor-never-needs-a-key", mutant: "M421", defect: "doctor never takes the key requirement from the tracker, so a branch pattern with no key passes for a project with a tracker", killedBy: [TRACKER_NEEDS_KEY], edits: [swap(DOCTOR_NAMING, 'const keyRequired = rows.has("tracker.kind") && valueOf("tracker.kind") !== "none";', "const keyRequired = false;")] },
];
