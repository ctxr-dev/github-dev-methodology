export class DeadlineExceeded extends Error {
  constructor(limitMs) {
    super(`calmer: no answer within ${limitMs} ms`);
    this.name = "DeadlineExceeded";
  }
}

export function withDeadline(work, limitMs) {
  let timer = null;
  const late = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new DeadlineExceeded(limitMs)), limitMs);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}
