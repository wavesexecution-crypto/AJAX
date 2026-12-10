export class AjaxError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = "AjaxError";
    this.status = status;
    this.code = code;
    if (details !== undefined) this.details = details;
  }
}

export const badRequest = (message, details) => new AjaxError(400, "validation_error", message, details);
export const unauthorized = (message = "Authentication required") =>
  new AjaxError(401, "unauthorized", message);
export const forbidden = (message = "Insufficient permissions") =>
  new AjaxError(403, "forbidden", message);
export const notFound = (what = "Resource") => new AjaxError(404, "not_found", `${what} not found`);
export const conflict = (message) => new AjaxError(409, "conflict", message);
export const configError = (message, details) => new AjaxError(500, "config_error", message, details);
