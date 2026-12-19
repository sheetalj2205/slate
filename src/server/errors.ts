import type { ApiError } from "@/contracts";

type Code = ApiError["error"]["code"];

/** A failure the API turns into a JSON error with the right status. */
export class ApiFailure extends Error {
  constructor(
    public status: number,
    public code: Code,
    message: string,
    public latest?: unknown,
  ) {
    super(message);
  }
}

export const notFound = (what: string) => new ApiFailure(404, "not_found", `${what} not found.`);
export const stale = (message: string, latest?: unknown) => new ApiFailure(409, "stale_version", message, latest);
export const conflict = (code: Code, message: string, latest?: unknown) => new ApiFailure(409, code, message, latest);
export const invalid = (message: string) => new ApiFailure(422, "invalid_terms", message);
