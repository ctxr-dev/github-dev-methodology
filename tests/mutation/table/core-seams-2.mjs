const EXEC = "plugins/calmer/skills/calmer/scripts/core/exec.mjs";
const EXEC_PROC_TEST = "tests/seams/exec-proc-fallback.test.mjs";

const swap = (file, find, replace) => ({ file, find, replace });
const killer = (file, test) => ({ file, test });
const PROCESS_ROW = "  const processRow = (pid) => psRow(pid) ?? kernelRow(pid);";
const KERNEL_PARENT = "    return match === null ? null : { ppid: Number(match[2]), comm: match[1] };";
const KERNEL_UNREADABLE = ["    } catch {", "      return null;", "    }", "    const match = PROC_STAT_ROW"].join("\n");

export const rows = [
  { id: "m2280-a-ps-that-fails-has-no-kernel-fallback", mutant: "M2280", defect: "exec.mjs asks only ps for a process, so a BusyBox ps that rejects -p makes every client lookup unknown and init can never finish on Alpine", killedBy: [killer(EXEC_PROC_TEST, "a ps that rejects -p, as BusyBox does, is replaced by the process table of the kernel and finds the client")], edits: [swap(EXEC, PROCESS_ROW, "  const processRow = (pid) => psRow(pid);")] },
  { id: "m2281-the-kernel-row-reads-the-wrong-parent", mutant: "M2281", defect: "exec.mjs takes the parent of every process from the kernel table as process 1, so a client above is never met", killedBy: [killer(EXEC_PROC_TEST, "a ps that rejects -p, as BusyBox does, is replaced by the process table of the kernel and finds the client")], edits: [swap(EXEC, KERNEL_PARENT, "    return match === null ? null : { ppid: 1, comm: match[1] };")] },
  { id: "m2282-an-unreadable-kernel-table-counts-as-the-top", mutant: "M2282", defect: "exec.mjs reads a process that the kernel table does not show as the top of the tree, so a machine whose ps fails and whose table is missing is told that no client is above", killedBy: [killer(EXEC_PROC_TEST, "a ps that cannot answer and no readable process table count as a client above, the safe side")], edits: [swap(EXEC, KERNEL_UNREADABLE, ["    } catch {", '      return { ppid: 1, comm: "init" };', "    }", "    const match = PROC_STAT_ROW"].join("\n"))] },
  { id: "m2283-a-missing-ps-record-falls-back-to-the-kernel-table", mutant: "M2283", defect: "exec.mjs reads the kernel table when the ps record is missing or not executable, so the refusal on a record that cannot be trusted is lifted", killedBy: [killer(EXEC_PROC_TEST, "a record with no ps entry refuses even when a process table could answer")], edits: [swap(EXEC, PROCESS_ROW, "  const processRow = (pid) => { try { return psRow(pid) ?? kernelRow(pid); } catch { return kernelRow(pid); } };")] },
  { id: "m2284-the-kernel-table-is-asked-before-ps", mutant: "M2284", defect: "exec.mjs asks the kernel table first and ps only when the table has no row, so the answer of the recorded ps is no longer the one that counts", killedBy: [killer(EXEC_PROC_TEST, "a ps that answers is believed, and the process table is not asked")], edits: [swap(EXEC, PROCESS_ROW, "  const processRow = (pid) => kernelRow(pid) ?? psRow(pid);")] },
];
