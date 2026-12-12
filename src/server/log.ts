import "server-only";

import { Resend } from "resend";
import type { PoolClient } from "pg";
import { pool } from "./db";

export async function writeLog(
  message: string, severity: "error" | "warning" | "info" = "error", notify = true, client?: PoolClient,
): Promise<void> {
  await (client ?? pool).query("INSERT INTO logs (severity, message) VALUES ($1, $2)", [severity, message]);

  // Transaction callers send the notification after committing and releasing their client.
  if (notify && !client) await sendNotification(message);
}

export async function sendNotification(message: string, subject = "New log added to The Cave"): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  const to = process.env.LOG_EMAIL_TO;
  if (!apiKey || !to) {
    console.error("Could not send a notification email: RESEND_API_KEY or LOG_EMAIL_TO is missing.");
    return;
  }

  try {
    const resend = new Resend(apiKey);
    const { error } = await resend.emails.send({
      from: "The Cave <logs@thecave.website>",
      to,
      subject,
      text: message,
    }, { signal: AbortSignal.timeout(5000) });
    // Resend reports API failures in the response rather than throwing.
    if (error) {
      console.error("Could not send a notification email through Resend.", {
        errorType: error.name,
        statusCode: error.statusCode,
      });
    }
  } catch {
    console.error("Could not send a notification email through Resend.");
  }
}
