const SCRIPTS = "plugins/calmer/skills/calmer/scripts";
const DOCTOR_INIT = `${SCRIPTS}/core/doctor-checks/init-harness.mjs`;

const swap = (file, find, replace) => ({ file, find, replace });
const killer = (file, test) => ({ file, test });

const SAYS_NOT_SET_UP = killer("tests/init/not-set-up-here.test.mjs", "doctorChecks tells the user the repo is not set up here when the repo layer is not active");

export const rows = [
  { id: "m422-doctor-never-says-not-set-up", mutant: "M422", defect: "doctor never shows the line that the repo is not set up here, so a user in a repo that init never ran in gets a clean report", killedBy: [SAYS_NOT_SET_UP], edits: [swap(DOCTOR_INIT, "const repoSetUp = ports.identity == null ? undefined : isActive(repoLayer);", "const repoSetUp = undefined;")] },
];
