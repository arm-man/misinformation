import "server-only";

import { pool } from "./db";

export async function saveGeneralFeedback(studentId: number, message: string, email?: string): Promise<void> {
  if (!email) {
    await pool.query("INSERT INTO general_feedback (student_id, feedback) VALUES ($1, $2)", [studentId, message]);
    return;
  }

  // Save contact details and feedback together so a failed submission cannot save only the email.
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("UPDATE students SET email = $1 WHERE id = $2", [email, studentId]);
    await client.query("INSERT INTO general_feedback (student_id, feedback) VALUES ($1, $2)", [studentId, message]);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function canGiveQuestionFeedback(studentId: number, questionId: number): Promise<boolean> {
  const result = await pool.query(
    `SELECT 1 FROM session_questions
     JOIN sessions ON sessions.id = session_questions.session_id
     WHERE sessions.student_id = $1 AND sessions.completed_at IS NOT NULL
       AND session_questions.question_id = $2 LIMIT 1`,
    [studentId, questionId],
  );
  return Boolean(result.rowCount);
}

export async function saveQuestionFeedback(studentId: number, questionId: number, message: string): Promise<void> {
  await pool.query(
    "INSERT INTO question_feedback (student_id, question_id, feedback) VALUES ($1, $2, $3)",
    [studentId, questionId, message],
  );
}
