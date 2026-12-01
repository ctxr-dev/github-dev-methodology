import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createMasker } from "./mask.mjs";

const DATA_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "assets", "data", "secrets");
const REQUIRE_MANIFEST = false;

let shared = null;

const masker = () => (shared ??= createMasker({ dataDir: DATA_DIR, env: process.env, requireManifest: REQUIRE_MANIFEST }));

export const mask = (text, options) => masker().mask(text, options);

export const scan = (text, options) => masker().scan(text, options);

export const assertSendable = (text, context) => masker().assertSendable(text, context);
