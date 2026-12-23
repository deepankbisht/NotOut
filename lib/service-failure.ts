// Database and Redis exceptions can include credentials, query data or team names.
// Only known operational codes belong in logs.
const codes = new Set(["ECONNREFUSED", "ETIMEDOUT", "ECONNRESET", "ENOTFOUND", "EACCES", "ENOENT",
  "ENOSPC", "EMFILE", "ERR_SQLITE_ERROR", "28P01", "42P01", "53300", "57014", "57P01", "08006"]);

export function serviceFailure(event: "readiness" | "submission" | "report" | "game-read" | "migration" | "listener" | "page", error: unknown) {
  const code = error && typeof error === "object" && "code" in error ? error.code : undefined;
  return {event, code: typeof code === "string" && codes.has(code) ? code : "UNKNOWN"};
}
