const DROPPED = new Set([
  "NODE_TEST_CONTEXT", "GATE_REPORT", "GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMON_DIR", "GIT_PREFIX",
  "GIT_OBJECT_DIRECTORY", "GIT_ALTERNATE_OBJECT_DIRECTORIES", "GIT_NAMESPACE",
]);

export function childEnv(env) {
  return Object.fromEntries(Object.entries(env).filter(([key]) => !DROPPED.has(key)));
}
