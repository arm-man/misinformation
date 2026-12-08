import { cookies } from "next/headers";
import { findFeedbackQuestion, saveQuestionFeedback } from "@/server/feedback-data";
import { sendNotification } from "@/server/log";
import { apiError, describeStudent, positiveId, readJson, unexpectedPublicError, writePublicLog } from "@/server/public-log";
import { findStudent, STUDENT_COOKIE_NAME } from "@/server/students";

export const runtime = "nodejs";

export async function POST(request: Request, { params }: { params: Promise<{ questionId: string }> }): Promise<Response> {
  const questionId = positiveId((await params).questionId);
  if (questionId === null) return apiError(400, "INVALID_QUESTION_ID", "Invalid question.");
  const body = await readJson(request);
  if (!body || typeof body !== "object" || Array.isArray(body) ||
      !("message" in body) || typeof body.message !== "string" || body.message.trim().length < 5) {
    return apiError(400, "INVALID_FEEDBACK", "Enter at least five characters of feedback.");
  }
  try {
    const student = await findStudent((await cookies()).get(STUDENT_COOKIE_NAME)?.value);
    if (!student) return apiError(401, "STUDENT_REQUIRED", "Complete an examination first.");
    const question = await findFeedbackQuestion(student.id, questionId);
    if (!question) {
      return apiError(404, "QUESTION_NOT_FOUND", "Question not found in your completed examinations.");
    }
    const message = body.message.trim();
    await saveQuestionFeedback(student.id, questionId, message);
    const studentLabel = describeStudent(student);
    const questionLabel = `"${question.short_title}" in "${question.subject_title}"`;
    // The detailed feedback email below is the only notification for this event.
    await writePublicLog(`${studentLabel} submitted feedback on the question ${questionLabel}.`, "info", false);
    await sendNotification(`Feedback from ${studentLabel} on the question ${questionLabel}:\n\n${message}`, "New question feedback added to The Cave");
    return new Response(null, { status: 200 });
  } catch (error) {
    return unexpectedPublicError("Could not submit question feedback", error);
  }
}
