export function workItemsChecks({ trackerKind = null, workItems = null }) {
  if (trackerKind !== "github") return [{ id: "work-items", level: "ok", message: `the tracker is ${trackerKind ?? "none"}: no issue is read or written here` }];
  if (workItems === null) return [{ id: "work-items", level: "warn", message: "the tracker is github but no work-item store is available, so plan sync and validate are off here" }];
  return [{ id: "work-items", level: "ok", message: "the GitHub work-item store is available" }];
}

export const doctorChecks = (ports) => workItemsChecks({ trackerKind: ports.resolution?.tracker?.kind ?? null, workItems: ports.workItems ?? null });
