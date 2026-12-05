import { checkLabels } from "../../../plugins/calmer/skills/calmer/scripts/providers/github/labels.mjs";
import { checker, sandboxStore } from "../kit.mjs";

const ARCHIVE_COLOR = "cfd3d7";

export const labelsScenario = (names) => ({
  name: "labels: a label replaced by a native field is archived and the rename reads back",
  async run(ctx) {
    const { checks, check } = checker();
    const store = sandboxStore(ctx.gh);
    const created = await store.createLabel({ name: names.label, color: "ededed", description: "Run-tagged label that the live run archives" });
    check("the run-tagged label was created", created.status === 201, `status ${created.status}`);
    const planned = checkLabels({ labels: await store.labels(), hasIssueTypes: false }).fixes.filter((fix) => fix.op === "archive" && fix.name === names.label);
    check("validate labels plans one archive for the run-tagged label", planned.length === 1, `${planned.length} archive fixes`);
    const applied = await store.fixLabels(planned);
    check("the archive fix was applied", applied.done.length === 1 && applied.failed.length === 0, applied.failed.join("; "));
    const after = await store.labels();
    const archived = after.find((label) => label.name === names.archivedLabel);
    check("the archived label exists", archived !== undefined);
    check("the archived label carries the archive color and note", archived?.color.toLowerCase() === ARCHIVE_COLOR && archived.description.startsWith("Archived:"), `${archived?.color} ${archived?.description}`);
    check("the original label is gone", !after.some((label) => label.name === names.label));
    return { checks };
  },
});
