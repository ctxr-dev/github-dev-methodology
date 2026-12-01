import { mkdirSync, readdirSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { composeWorld, gitIn } from "../../seams/lib/compose-world.mjs";
import { nodeId } from "../../helpers/fake-gh/seed.mjs";
import { tmpDir } from "../../seams/lib/tmp.mjs";

const SHARED = fileURLToPath(new URL("../../helpers/fake-gh/handlers/", import.meta.url));
const TRACKER_HANDLER = fileURLToPath(new URL("../../../e2e/scenarios/lib/handlers/e2e-work-items.mjs", import.meta.url));
const ASSIGNEES_HANDLER = fileURLToPath(new URL("./handlers/claim-assignees.mjs", import.meta.url));
const SLUG = "acme/widgets";

function handlersDir(t) {
  const dir = join(tmpDir(t, "claim-handlers-"), "handlers");
  mkdirSync(dir);
  for (const name of readdirSync(SHARED).filter((file) => file.endsWith(".mjs"))) symlinkSync(join(SHARED, name), join(dir, name));
  symlinkSync(TRACKER_HANDLER, join(dir, "e2e-work-items.mjs"));
  symlinkSync(ASSIGNEES_HANDLER, join(dir, "claim-assignees.mjs"));
  return dir;
}

const issueOf = (number, blockedBy = []) => ({
  id: nodeId("Issue", number), number, url: `https://github.com/${SLUG}/issues/${number}`, title: `Issue ${number}`, body: "", state: "OPEN",
  authorLogin: "meshin-dev", typeId: null, parentId: null, labelIds: [], projectIds: [], fieldValues: [], blockedBy: blockedBy.map((blocker) => nodeId("Issue", blocker)), createdAt: "2026-12-01T00:00:00Z",
});

export function claimWorld(t, { human = false, clientEnv = { CLAUDECODE: "1" }, ...options } = {}) {
  const client = human ? {} : clientEnv;
  const world = composeWorld(t, { ...options, extraEnv: { FAKE_GH_HANDLERS: handlersDir(t), ...client } });
  gitIn(world.repo, "-c", "user.name=Claim Test", "-c", "user.email=claim@example.test", "-c", "commit.gpgsign=false", "commit", "--allow-empty", "-q", "-m", "first");
  world.fake.update((current) => {
    current.workItems = { issues: { [SLUG]: [issueOf(1), issueOf(2), issueOf(3, [2])] } };
  });
  const assignees = (number) => world.fake.world().workItems.issues[SLUG].find((issue) => issue.number === number).assignees ?? [];
  const assign = (number, ...logins) => world.fake.update((current) => { current.workItems.issues[SLUG].find((issue) => issue.number === number).assignees = logins; });
  const assignWrites = () => world.fake.calls().filter((call) => call.argv.some((arg) => /\/assignees$/.test(arg)));
  return Object.assign(world, { assignees, assignWrites, assign });
}
