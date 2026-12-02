import { createDecider } from "./decide-engine.mjs";
import { productionContext } from "./decide-defaults.mjs";
import * as ask from "./rows-ask.mjs";
import * as deny from "./rows-deny.mjs";
import * as fileTools from "./rows-file-tools.mjs";
import * as lock from "./rows-lock.mjs";
import * as ref from "./rows-ref.mjs";
import * as sentinel from "./rows-sentinel.mjs";

export { decideSecretsOnly } from "./decide-secrets-only.mjs";
export { decideLock } from "./lock-matrix.mjs";

export const ROW_MODULES = Object.freeze([deny, fileTools, lock, ask, ref, sentinel]);

export const decide = createDecider(ROW_MODULES, productionContext);
