import "server-only";

import type { Question, QuestionInput, QuestionTitle, Subject } from "@/lib/admin-types";
import { pool } from "./db";

const QUESTION_COLUMNS = `id, subject_id, short_title, question_text, choice1, choice2,
  choice3, choice4, answer, explanation, why_it_spreads, sources, is_active, political_leaning`;

function toQuestion(row: Question): Question {
  return {
    id: row.id,
    subject_id: row.subject_id,
    short_title: row.short_title,
    question_text: row.question_text,
    choice1: row.choice1,
    choice2: row.choice2,
    choice3: row.choice3,
    choice4: row.choice4,
    answer: row.answer,
    explanation: row.explanation,
    why_it_spreads: row.why_it_spreads,
    sources: row.sources,
    is_active: row.is_active,
    political_leaning: row.political_leaning,
  };
}

export async function getAdminSubjects(): Promise<Subject[]> {
  const result = await pool.query<Subject>(
    `SELECT subjects.id, subjects.title, subjects.is_active,
            COUNT(sessions.completed_at)::int AS completed_sessions
     FROM subjects LEFT JOIN sessions ON sessions.subject_id = subjects.id
     GROUP BY subjects.id, subjects.title, subjects.is_active
     ORDER BY subjects.title, subjects.id`,
  );
  return result.rows;
}

export async function updateAdminSubjectActive(subjectId: number, isActive: boolean): Promise<boolean> {
  const result = await pool.query(
    "UPDATE subjects SET is_active = $2 WHERE id = $1",
    [subjectId, isActive],
  );
  return result.rowCount === 1;
}

export async function getAdminQuestionTitles(): Promise<QuestionTitle[]> {
  const result = await pool.query<QuestionTitle>(
    `SELECT q.id, q.subject_id, q.short_title, q.is_active, q.political_leaning, q.answer,
            ARRAY[
              COUNT(*) FILTER (WHERE sq.choice = 0),
              COUNT(*) FILTER (WHERE sq.choice = 1),
              COUNT(*) FILTER (WHERE sq.choice = 2),
              COUNT(*) FILTER (WHERE sq.choice = 3),
              COUNT(*) FILTER (WHERE sq.choice = 4)
            ]::int[] AS choice_counts
     FROM questions q
     LEFT JOIN session_questions sq ON sq.question_id = q.id AND sq.choice IS NOT NULL
     GROUP BY q.id
     ORDER BY q.id`,
  );
  return result.rows;
}

export async function subjectExists(subjectId: number): Promise<boolean> {
  const result = await pool.query("SELECT 1 FROM subjects WHERE id = $1", [subjectId]);
  return result.rowCount !== 0;
}

export async function getAdminQuestions(subjectId: number): Promise<Question[]> {
  const result = await pool.query<Question>(
    `SELECT ${QUESTION_COLUMNS} FROM questions WHERE subject_id = $1 ORDER BY id ASC`,
    [subjectId],
  );
  return result.rows.map(toQuestion);
}

function questionValues(input: QuestionInput): (string | number | boolean | null)[] {
  return [
    input.short_title, input.question_text, input.choice1, input.choice2,
    input.choice3, input.choice4, input.answer, input.explanation,
    input.why_it_spreads, input.sources, input.is_active, input.political_leaning,
  ];
}

export async function createAdminQuestion(subjectId: number, input: QuestionInput): Promise<Question | null> {
  const result = await pool.query<Question>(
    `INSERT INTO questions (subject_id, short_title, question_text, choice1, choice2,
      choice3, choice4, answer, explanation, why_it_spreads, sources, is_active, political_leaning)
     SELECT $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13
     WHERE EXISTS (SELECT 1 FROM subjects WHERE id = $1)
     RETURNING ${QUESTION_COLUMNS}`,
    [subjectId, ...questionValues(input)],
  );
  return result.rows[0] ? toQuestion(result.rows[0]) : null;
}

export async function updateAdminQuestion(questionId: number, input: QuestionInput): Promise<Question | null> {
  const result = await pool.query<Question>(
    `UPDATE questions SET short_title = $2, question_text = $3, choice1 = $4,
      choice2 = $5, choice3 = $6, choice4 = $7, answer = $8,
      explanation = $9, why_it_spreads = $10, sources = $11, is_active = $12,
      political_leaning = $13
     WHERE id = $1 RETURNING ${QUESTION_COLUMNS}`,
    [questionId, ...questionValues(input)],
  );
  return result.rows[0] ? toQuestion(result.rows[0]) : null;
}
