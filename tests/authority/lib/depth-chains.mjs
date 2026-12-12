const quote = (text) => `"${text.replace(/[\\"$`]/g, "\\$&")}"`;
const repeated = (word) => (depth, command) => `${`${word} `.repeat(depth)}${command}`;
const nestedShell = (shell) => (depth, command) => (depth === 0 ? command : `${shell} -c ${quote(nestedShell(shell)(depth - 1, command))}`);

export const CHAINS = {
  env: { build: repeated("env"), depths: [9, 12, 40] },
  nice: { build: repeated("nice"), depths: [9, 12] },
  command: { build: repeated("command"), depths: [9, 12] },
  exec: { build: repeated("exec"), depths: [9, 12] },
  nohup: { build: repeated("nohup"), depths: [9, 12] },
  "timeout 5": { build: repeated("timeout 5"), depths: [9, 12] },
  eval: { build: repeated("eval"), depths: [9, 12] },
  "bash -c": { build: nestedShell("bash"), depths: [9, 11] },
  "zsh -c": { build: nestedShell("zsh"), depths: [9, 11] },
};
