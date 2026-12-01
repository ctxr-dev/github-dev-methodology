import { loadSeams } from "./seams.mjs";

const [scripts, number, actor] = process.argv.slice(2);
const { load, assertSendable } = await loadSeams(scripts);
const { productionContext } = await load("bootstrap.mjs");
const context = await productionContext({ assertSendable })({});
process.stdout.write(`${JSON.stringify(await context.workItems.claim(Number(number), { actor }))}\n`);
