export class NamingError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "NamingError";
    this.code = code;
  }
}
