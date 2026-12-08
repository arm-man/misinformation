import "server-only";

import { Resend } from "resend";
import { pool } from "./db";

export async function writeLog(message: string, severity: "error" | "warning" | "info" = "error", notify = true): Promise<void> {
  await pool.query("INSERT INTO logs (severity, message) VALUES ($1, $2)", [severity, message]);

  // The pool query commits before email is attempted; delivery cannot roll back the log.
  if (notify) await sendNotification(message);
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
