import { createBudget } from "../../../plugins/calmer/skills/calmer/scripts/core/request/budget.mjs";
import { openStore } from "../../../plugins/calmer/skills/calmer/scripts/core/request/store.mjs";
import { STORM_TIMING } from "./storm-timing.mjs";

const [path, count] = process.argv.slice(2);
const kv = await openStore(path);
const budget = createBudget(kv, STORM_TIMING);
const slots = [];
for (let index = 0; index < Number(count); index += 1) {
  const { slot } = budget.reserveWriteSlot(Date.now(), "core");
  slots.push(slot);
  const wait = slot - Date.now();
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
}
kv.close();
process.stdout.write(JSON.stringify(slots));
