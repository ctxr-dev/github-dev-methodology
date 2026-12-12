import { createHash } from "node:crypto";
import { MATRIX_LEGS } from "../../tools/gate/verify.mjs";

const PACKED = { "package.json": "{}\n", "lib/index.mjs": "export {};\n" };
const sha256 = (content) => createHash("sha256").update(content).digest("hex");
const passing = (name) => ({ name, total: 4, failed: 0, skipped: 0 });

export const matrixSection = () => [
  ...MATRIX_LEGS.map(passing),
  {
    name: "tarball",
    total: Object.keys(PACKED).length,
    failed: 0,
    skipped: 0,
    files: Object.entries(PACKED).map(([path, content]) => ({ path, sha256: sha256(content) })),
  },
  { name: "skills-exclusion", total: 1, failed: 0, skipped: 0 },
];
