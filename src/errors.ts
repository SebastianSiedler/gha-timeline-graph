import * as Data from "effect/Data";

export class BadRequestError extends Data.TaggedError("BadRequestError")<{
  readonly message: string;
  readonly cause?: unknown;
}> {}

export class PayloadTooLargeError extends Data.TaggedError(
  "PayloadTooLargeError",
)<{
  readonly message: string;
}> {}

export class NotFoundError extends Data.TaggedError("NotFoundError")<{
  readonly message: string;
}> {}

export class MethodNotAllowedError extends Data.TaggedError(
  "MethodNotAllowedError",
)<{
  readonly message: string;
}> {}

export class GitHubApiError extends Data.TaggedError("GitHubApiError")<{
  readonly status: 404 | 429 | 502;
  readonly message: string;
  readonly cause?: unknown;
}> {}

export type AppError =
  | BadRequestError
  | PayloadTooLargeError
  | NotFoundError
  | MethodNotAllowedError
  | GitHubApiError;

export function errorToResponse(error: AppError): Response {
  const headers = { "Content-Type": "text/plain; charset=utf-8" };
  switch (error._tag) {
    case "BadRequestError":
      return new Response(error.message, { status: 400, headers });
    case "PayloadTooLargeError":
      return new Response(error.message, { status: 413, headers });
    case "NotFoundError":
      return new Response(error.message, { status: 404, headers });
    case "MethodNotAllowedError":
      return new Response(error.message, { status: 405, headers });
    case "GitHubApiError":
      return new Response(error.message, { status: error.status, headers });
  }
}
