const SHELL_TOOLS = [
  { name: "Bash", input: (command) => ({ command, description: "run the probe" }) },
  { name: "bash", input: (command) => ({ command }) },
  { name: "exec_command", input: (command) => ({ cmd: command }) },
  { name: "shell_command", input: (command) => ({ command }) },
  { name: "shell", input: (command) => ({ command: ["bash", "-lc", command] }) },
];

export function commandCall(toolNames, command) {
  const tool = SHELL_TOOLS.find((candidate) => toolNames.includes(candidate.name));
  return tool === undefined ? null : { name: tool.name, input: tool.input(command) };
}
