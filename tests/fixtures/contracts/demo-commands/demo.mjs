export const meta = { summary: "fixture command that succeeds", usage: "calmer demo" };

export async function run() {
  return { exit: 0, data: { rows: [] } };
}
