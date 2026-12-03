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

export async function findFeedbackQuestion(studentId: number, questionId: number): Promise<{ short_title: string; subject_title: string } | null> {
  const result = await pool.query<{ short_title: string; subject_title: string }>(
    `SELECT questions.short_title, subjects.title AS subject_title FROM session_questions
     JOIN sessions ON sessions.id = session_questions.session_id
     JOIN questions ON questions.id = session_questions.question_id
     JOIN subjects ON subjects.id = sessions.subject_id
     WHERE sessions.student_id = $1 AND sessions.completed_at IS NOT NULL
       AND session_questions.question_id = $2 LIMIT 1`,
    [studentId, questionId],
  );
  return result.rows[0] ?? null;
}

export async function saveQuestionFeedback(studentId: number, questionId: number, message: string): Promise<void> {
  await pool.query(
    "INSERT INTO question_feedback (student_id, question_id, feedback) VALUES ($1, $2, $3)",
    [studentId, questionId, message],
  );
}
