import "server-only";

import { hasAdminAccess } from "./admin-auth";
import { writeLog } from "./log";

export function apiError(status: number, code: string, message: string): Response {
  return Response.json({ error: { code, message } }, { status });
}

export async function requireAdmin(): Promise<Response | null> {
  if (await hasAdminAccess()) return null;
  return apiError(401, "ADMIN_AUTH_REQUIRED", "Sign in to Administration.");
}

export function positiveId(value: string): number | null {
  if (!/^[1-9]\d*$/.test(value)) return null;
  const number = Number(value);
  return Number.isSafeInteger(number) ? number : null;
}

export async function readJson(request: Request): Promise<unknown> {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) return null;
  try {
    return await request.json();
  } catch {
    return null;
  }
}

function describeAdminError(error: unknown): string {
  const kind = error instanceof Error ? error.name : "UnknownError";
  const errors: unknown[] = error instanceof AggregateError ? [error, ...error.errors] : [error];
  // Error codes identify connection and schema failures without exposing SQL or credentials.
  const codes = errors.flatMap((item) => {
    if (item && typeof item === "object" && "code" in item
      && typeof item.code === "string" && /^[A-Z0-9_]{1,32}$/.test(item.code)) {
      return [item.code];
    }
    return [];
  });
  return codes.length ? `${kind} (${[...new Set(codes)].join(", ")})` : kind;
}

export async function unexpectedAdminError(context: string, error: unknown): Promise<Response> {
  // Keep SQL values, cookies, and credentials out of operational logs.
  const message = `${context}. Error details: ${describeAdminError(error)}.`;
  try {
    await writeLog(message);
  } catch (loggingError) {
    console.error("Could not write an Administration error to the logs table.", {
      originalError: message,
      loggingError: describeAdminError(loggingError),
    });
  }
  return apiError(500, "INTERNAL_ERROR", "Something went wrong. Please try again.");
}
