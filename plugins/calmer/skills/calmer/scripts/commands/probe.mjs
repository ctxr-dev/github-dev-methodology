export const meta = { description: "A no-op that the hook always denies, to prove that the client obeys a deny", surfaces: "none", needs: [], canary: { args: [] } };

export async function run() {
  return { exit: 0, lines: ["calmer probe ran: the client did not obey the deny. Run calmer doctor in your own terminal."] };
}
