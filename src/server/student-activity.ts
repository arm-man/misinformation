import "server-only";

import { pool } from "./db";
import { sendNotification, writeLog } from "./log";
import { describeStudent } from "./public-log";

const STUDENT_RETURN_THRESHOLD_MINUTES = 60;
const SILENT_RETURN_STUDENT_IDS = new Set([5, 22, 23]);

type ActivityStudent = { id: number; email: string | null; last_active_at: Date };

function formatElapsedTime(elapsedMinutes: number): string {
  const units = [
    { value: Math.floor(elapsedMinutes / (24 * 60)), name: "day" },
    { value: Math.floor(elapsedMinutes / 60) % 24, name: "hour" },
    { value: elapsedMinutes % 60, name: "minute" },
  ];
  return units.filter(({ value }) => value > 0).slice(0, 2)
    .map(({ value, name }) => `${value} ${name}${value === 1 ? "" : "s"}`).join(" and ");
}

export async function recordStudentActivity(student: ActivityStudent): Promise<void> {
  // Reuse the lookup's timestamp so ordinary requests need no additional database work.
  if (Date.now() - student.last_active_at.getTime() < STUDENT_RETURN_THRESHOLD_MINUTES * 60_000) return;

  try {
    const client = await pool.connect();
    let committed = false;
    let message: string | undefined;
    try {
      await client.query("BEGIN");
      // Recheck the current row under a lock: a concurrent return may have reset the interval.
      // Database time stays fixed throughout this transaction, including the timestamp update.
      const result = await client.query<{ elapsed_minutes: number }>(
        `SELECT FLOOR(EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - last_active_at)) / 60)::integer AS elapsed_minutes
         FROM students WHERE id = $1
           AND last_active_at <= CURRENT_TIMESTAMP - ($2 * INTERVAL '1 minute')
         FOR UPDATE`,
        [student.id, STUDENT_RETURN_THRESHOLD_MINUTES],
      );
      const activity = result.rows[0];
      if (!activity) return;

      const updated = await client.query<{ last_active_at: Date }>(
        "UPDATE students SET last_active_at = CURRENT_TIMESTAMP WHERE id = $1 RETURNING last_active_at",
        [student.id],
      );
      if (!SILENT_RETURN_STUDENT_IDS.has(student.id)) {
        message = `${describeStudent(student)} returned after ${formatElapsedTime(activity.elapsed_minutes)}.`;
        // A failed log insert must also roll back the timestamp, allowing a later request to retry.
        await writeLog(message, "info", false, client);
      }
      await client.query("COMMIT");
      committed = true;
      student.last_active_at = updated.rows[0].last_active_at;
    } finally {
      try {
        if (!committed) await client.query("ROLLBACK");
      } finally {
        client.release();
      }
    }
    // Release the row lock and commit the log before attempting its best-effort email.
    if (message) await sendNotification(message);
  } catch {
    // Tracking is supplementary; database/log failures must not prevent Student retrieval.
    console.error(`Could not record activity for ${describeStudent(student)}.`);
  }
}
