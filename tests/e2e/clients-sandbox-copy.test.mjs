import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { wireClient } from "../../e2e/clients/setup.mjs";
import { PLUGIN_SOURCE, installProduct } from "../../e2e/scenarios/lib/product.mjs";

const CLIENTS = ["claude", "omp", "codex"];

function sandboxProduct(t) {
  const root = mkdtempSync(join(tmpdir(), "client-copy-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const account = join(root, "account");
  mkdirSync(account);
  return { root, product: installProduct({ root, account }) };
}

const wire = (client, plugin, root) => wireClient({ client, home: join(root, "home"), project: join(root, "repo"), baseUrl: "http://127.0.0.1:9", plugin, shimDir: join(root, "bin") });

const wiredTo = (recipe, folder) => JSON.stringify([recipe.args, recipe.files, recipe.env]).includes(folder);

test("each client that a proof starts is wired to the sandbox copy and never to the plugin of the repository", (t) => {
  const { root, product } = sandboxProduct(t);
  assert.notEqual(product.plugin, PLUGIN_SOURCE);
  for (const client of CLIENTS) {
    const recipe = wire(client, product.plugin, root);
    assert.ok(wiredTo(recipe, product.plugin), `${client} is not wired to the sandbox copy`);
    assert.ok(!wiredTo(recipe, PLUGIN_SOURCE), `${client} is wired to the plugin of the repository`);
  }
});

test("the same check names a client that is wired to the plugin of the repository", (t) => {
  const { root, product } = sandboxProduct(t);
  for (const client of CLIENTS) {
    const recipe = wire(client, PLUGIN_SOURCE, root);
    assert.ok(wiredTo(recipe, PLUGIN_SOURCE), `${client} lost the folder that it was given`);
    assert.ok(!wiredTo(recipe, product.plugin), `${client} names a folder that it was not given`);
  }
});
