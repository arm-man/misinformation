import "server-only";

import { writeLog } from "./log";

export function describeStudent(student: { id: number; email: string | null }): string {
  return `Student ${student.id} (${student.email || "no email provided"})`;
}

export async function writePublicLog(message: string, severity: "error" | "warning" | "info" = "info", notify = true): Promise<void> {
  try {
    await writeLog(message, severity, notify);
  } catch {
    console.error("Could not write a public event to the logs table.");
  }
}

export function positiveId(value: string): number | null {
  if (!/^[1-9]\d*$/.test(value)) return null;
  const number = Number(value);
  return Number.isSafeInteger(number) ? number : null;
}

export async function unexpectedPublicError(context: string, error: unknown): Promise<Response> {
  const kind = error instanceof Error ? error.name : "UnknownError";
  await writePublicLog(`${context}. Error type: ${kind}.`, "error");
  return apiError(500, "INTERNAL_ERROR", "Something went wrong. Please try again.");
}

export async function withPublicPageLogging<T>(context: string, load: () => Promise<T>): Promise<T> {
  try {
    return await load();
  } catch (error) {
    const kind = error instanceof Error ? error.name : "UnknownError";
    await writePublicLog(`${context}. Error type: ${kind}.`, "error");
    throw error;
  }
}

export function apiError(status: number, code: string, message: string): Response {
  return Response.json({ error: { code, message } }, { status });
}

export async function readJson(request: Request): Promise<unknown> {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) return null;
  try {
    return await request.json();
  } catch {
    return null;
  }
}
