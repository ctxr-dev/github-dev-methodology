const LIMIT = 100;
let seen = 0;

process.on("unhandledRejection", () => {
  seen += 1;
  if (seen === LIMIT) process.exit(99);
});
