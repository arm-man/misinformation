import { cookies } from "next/headers";
import { isValidEmail } from "@/lib/email";
import { saveGeneralFeedback } from "@/server/feedback-data";
import { sendNotification } from "@/server/log";
import { apiError, describeStudent, readJson, unexpectedPublicError, writePublicLog } from "@/server/public-log";
import { createStudent, findStudent, STUDENT_COOKIE_NAME, studentCookieOptions } from "@/server/students";

export const runtime = "nodejs";

export async function POST(request: Request): Promise<Response> {
  const body = await readJson(request);
  if (!body || typeof body !== "object" || Array.isArray(body) ||
      !("message" in body) || typeof body.message !== "string" || body.message.trim().length < 5) {
    return apiError(400, "INVALID_FEEDBACK", "Enter at least five characters of feedback.");
  }
  if ("email" in body && (typeof body.email !== "string" || (body.email.trim() && !isValidEmail(body.email.trim())))) {
    return apiError(400, "INVALID_EMAIL", "Enter a valid email address of 60 characters or fewer.");
  }
  try {
    const message = body.message.trim();
    const email = "email" in body && typeof body.email === "string" ? body.email.trim() || undefined : undefined;
    const cookieStore = await cookies();
    const existing = await findStudent(cookieStore.get(STUDENT_COOKIE_NAME)?.value);
    const student = existing ?? await createStudent();
    await saveGeneralFeedback(student.id, message, email);
    if (!existing) cookieStore.set(studentCookieOptions(student.key));
    // Use the newly saved email when this submission also updates contact details.
    const studentLabel = describeStudent({ ...student, email: email ?? student.email });
    // The detailed feedback email includes contact details, so these logs need no separate emails.
    if (email) await writePublicLog(`${studentLabel} saved their email address.`, "info", false);
    await writePublicLog(`${studentLabel} submitted general feedback.`, "info", false);
    await sendNotification(`General feedback from ${studentLabel}:\n\n${message}`, "New general feedback added to The Cave");
    return new Response(null, { status: 200 });
  } catch (error) {
    return unexpectedPublicError("Could not submit general feedback", error);
  }
}
