import assert from "node:assert/strict";
import { homedir } from "node:os";
import { test } from "node:test";
import { allowDigest, loadKey } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/allow.mjs";
import { computeEpoch } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/pushscan.mjs";
import { exactDigestOf, fileValues, pluginVersion, scanEpoch, secretsTreeDigest } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/scanrecord.mjs";
import { makeRepo } from "./gitfix.mjs";
import { NOW, newEnv } from "./helpers.mjs";

test("the epoch of a push is made of the plugin version, the digest of the secrets tree, the dataset, the exact values and the allowlist", async () => {
  const env = newEnv();
  const { work } = makeRepo();
  const key = loadKey(env.home);
  const expected = scanEpoch({
    version: pluginVersion(),
    treeDigest: secretsTreeDigest(),
    datasetDigest: (await env.masker.status()).digest,
    exactDigest: exactDigestOf(fileValues({ folders: [work, homedir()], key }), key),
    allowDigest: allowDigest({ home: env.home, atomic: env.atomic, now: NOW }),
    engines: [],
  });
  assert.equal(await computeEpoch({ ...env, root: work, now: NOW }), expected);
});
