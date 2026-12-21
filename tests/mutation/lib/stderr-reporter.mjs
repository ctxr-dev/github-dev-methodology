export default async function* stderrReporter(source) {
  for await (const event of source) {
    if (event.type === "test:stderr") yield event.data.message;
  }
}
