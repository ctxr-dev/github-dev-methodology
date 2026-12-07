import assert from "node:assert/strict";
import { test } from "node:test";
import { doctorPorts } from "../../plugins/calmer/skills/calmer/scripts/core/doctor/ports.mjs";
import { ON_DISK_VERSION } from "../../plugins/calmer/skills/calmer/scripts/core/fs-atomic.mjs";
import { toolPathsFile } from "../../plugins/calmer/skills/calmer/scripts/core/paths.mjs";
import { doctorWorld } from "./lib/world.mjs";

const ANCESTOR = "claude";

const portsOf = (world) => doctorPorts({ home: world.home, account: null, env: { PATH: "" }, atomic: world.ports.atomic, exec: { clientAncestor: () => ANCESTOR } });

test("a home whose tool-paths file is recorded asks the exec seam for the client ancestor", async (t) => {
  const world = doctorWorld(t);
  await world.ports.atomic.writeKind("tool-paths", toolPathsFile(world.home), { v: ON_DISK_VERSION, ps: "/bin/ps" });
  assert.equal(portsOf(world).ancestor, ANCESTOR);
});

test("a home with no recorded tool-paths file never asks the exec seam for the client ancestor", (t) => {
  const world = doctorWorld(t);
  assert.equal(portsOf(world).ancestor, null);
});
