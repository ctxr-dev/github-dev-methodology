process.umask(0o022);

process.on("exit", () => {
  process.stderr.write(`umask=${process.umask().toString(8).padStart(4, "0")}\n`);
});
