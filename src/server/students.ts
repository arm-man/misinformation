import "server-only";

import { randomBytes } from "node:crypto";
import { headers } from "next/headers";
import { pool } from "./db";
import { sendNotification } from "./log";
import { describeStudent, writePublicLog } from "./public-log";
import { recordStudentActivity } from "./student-activity";
import type { StudentGeography } from "./student-geography";
import {
  getStudentGeography, hasStudentGeography, isSameStudentGeography,
  mergeStudentGeography, readStudentGeography,
} from "./student-geography";

export const STUDENT_COOKIE_NAME = "misinformation_student";
const STUDENT_COOKIE_MAX_AGE = 365 * 24 * 60 * 60;

export type Student = StudentGeography & {
  id: number; key: string; email: string | null; guidelines_read: boolean; last_active_at: Date;
};

export function studentCookieOptions(key: string) {
  return {
    name: STUDENT_COOKIE_NAME,
    value: key,
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: STUDENT_COOKIE_MAX_AGE,
  };
}

export async function findStudent(key: string | undefined): Promise<Student | null> {
  if (!key || !/^[0-9a-f]{16}$/.test(key)) return null;
  const result = await pool.query<Student>(
    `SELECT id, key, email, guidelines_read, last_active_at, country_code, region_code, city, postal_code
     FROM students WHERE key = $1`,
    [key],
  );
  const student = result.rows[0];
  if (!student) return null;
  await recordStudentActivity(student);
  const incoming = readStudentGeography(await headers());
  if (!hasStudentGeography(incoming)) return student;
  const oldGeography = getStudentGeography(student);
  const newGeography = mergeStudentGeography(oldGeography, incoming);
  if (isSameStudentGeography(oldGeography, newGeography)) return student;

  let updated: Student | undefined;
  try {
    const result = await pool.query<Student>(
      `UPDATE students SET country_code = $1, region_code = $2, city = $3, postal_code = $4
       WHERE id = $5
         AND country_code IS NOT DISTINCT FROM $6 AND region_code IS NOT DISTINCT FROM $7
         AND city IS NOT DISTINCT FROM $8 AND postal_code IS NOT DISTINCT FROM $9
       RETURNING id, key, email, guidelines_read, last_active_at, country_code, region_code, city, postal_code`,
      [newGeography.country_code, newGeography.region_code, newGeography.city, newGeography.postal_code,
        student.id, oldGeography.country_code, oldGeography.region_code, oldGeography.city, oldGeography.postal_code],
    );
    updated = result.rows[0];
  } catch (error) {
    // Geography is supplementary; its failure must not prevent normal Student retrieval.
    const kind = error instanceof Error ? error.name : "UnknownError";
    await writePublicLog(`Could not update geography for ${describeStudent(student)}. Error type: ${kind}.`, "error");
    return student;
  }
  // Another request may have changed this snapshot already. Avoid stale writes and duplicate logs.
  if (!updated) return student;
  const persisted = JSON.stringify(getStudentGeography(updated));
  const studentLabel = describeStudent(updated);
  const message = hasStudentGeography(oldGeography)
    ? `${studentLabel} geography has changed. Old geography: ${JSON.stringify(oldGeography)}. New geography: ${persisted}.`
    : `${studentLabel} geography has been populated. Geography: ${persisted}.`;
  await writePublicLog(message, "info");
  return updated;
}

export async function createStudent(email: string | null = null): Promise<Student> {
  const geography = readStudentGeography(await headers());
  // A Key collision is exceptionally unlikely, but the unique constraint is authoritative.
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const key = randomBytes(8).toString("hex");
    try {
      const result = await pool.query<Student>(
        `INSERT INTO students (key, email, country_code, region_code, city, postal_code)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, key, email, guidelines_read, last_active_at, country_code, region_code, city, postal_code`,
        [key, email, geography.country_code, geography.region_code, geography.city, geography.postal_code],
      );
      const student = result.rows[0];
      const creation = student.email
        ? `Student id ${student.id} created with email: ${student.email}.`
        : `Student id ${student.id} created.`;
      const message = `${creation} Geography: ${JSON.stringify(getStudentGeography(student))}.`;
      // Keep a single creation event and its existing notification after insertion succeeds.
      await writePublicLog(message, "info", false);
      await sendNotification(message, "New student created in The Cave");
      return student;
    } catch (error) {
      if (!isKeyCollision(error)) throw error;
    }
  }
  throw new Error("Could not generate a unique Student Key.");
}

function isKeyCollision(error: unknown): boolean {
  return error !== null && typeof error === "object" &&
    "code" in error && error.code === "23505" &&
    "constraint" in error && error.constraint === "students_key_key";
}

export async function saveStudentEmail(studentId: number, email: string): Promise<void> {
  await pool.query("UPDATE students SET email = $1 WHERE id = $2", [email, studentId]);
}

export async function acknowledgeStudentGuidelines(studentId: number): Promise<void> {
  await pool.query("UPDATE students SET guidelines_read = true WHERE id = $1", [studentId]);
}
