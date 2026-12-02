export function groupAlive(pid) {
  try {
    process.kill(-pid, 0);
    return true;
  } catch (error) {
    return error.code === "EPERM";
  }
}

export function killGroup(pid) {
  try {
    process.kill(-pid, "SIGKILL");
  } catch {
    return;
  }
}
