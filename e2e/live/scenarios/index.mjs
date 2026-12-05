import { labelsScenario } from "./labels.mjs";
import { cleanupScenario, seedScenario } from "./lifecycle.mjs";
import { planSyncScenario } from "./plan-sync.mjs";
import { mergeAsyncScenario, prLoopScenario } from "./pull-request.mjs";
import { documentsScenario, mergeQueueScenario, rulesetsScenario, stacksScenario } from "./reads.mjs";

export function liveScenarios(names) {
  const state = {};
  return [
    seedScenario(state),
    planSyncScenario(names, state),
    labelsScenario(names),
    prLoopScenario(names, state),
    mergeAsyncScenario(names, state),
    stacksScenario(),
    documentsScenario(),
    rulesetsScenario(),
    mergeQueueScenario(),
    cleanupScenario(names),
  ];
}
