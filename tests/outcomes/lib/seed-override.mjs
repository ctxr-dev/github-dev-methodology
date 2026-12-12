import { createHash } from "node:crypto";
import { join } from "node:path";

const digestOf = (value) => createHash("sha256").update(String(value)).digest("hex").slice(0, 16);

export const seedOverride = ({ atomic, home, pr, thread, who, at }) =>
  atomic.writeKind("gate-override", join(home, "overrides", digestOf(pr), `${digestOf(thread)}.json`), { v: 2, pr, thread, who, at });
