import { cookies } from "next/headers";
import { findFeedbackQuestion } from "@/server/feedback-data";
import { apiError, describeStudent, positiveId, readJson, unexpectedPublicError, writePublicLog } from "@/server/public-log";
import { findStudent, STUDENT_COOKIE_NAME } from "@/server/students";

export const runtime = "nodejs";

const providers = new Set(["ChatGPT", "Gemini", "Claude", "Grok", "Perplexity"]);

export async function POST(request: Request, { params }: { params: Promise<{ questionId: string }> }): Promise<Response> {
  const questionId = positiveId((await params).questionId);
  if (questionId === null) return apiError(400, "INVALID_QUESTION_ID", "Invalid question.");
  const body = await readJson(request);
  if (!body || typeof body !== "object" || !("provider" in body) ||
      typeof body.provider !== "string" || !providers.has(body.provider)) {
    return apiError(400, "INVALID_PROVIDER", "Invalid AI provider.");
  }

  try {
    const student = await findStudent((await cookies()).get(STUDENT_COOKIE_NAME)?.value);
    if (!student) return apiError(401, "STUDENT_REQUIRED", "Complete an examination first.");
    const question = await findFeedbackQuestion(student.id, questionId);
    if (!question) return apiError(404, "QUESTION_NOT_FOUND", "Question not found in your completed examinations.");

    await writePublicLog(
      `${describeStudent(student)} clicked ${body.provider} under Ask AI for Question ${questionId} "${question.short_title}" in "${question.subject_title}".`,
      "info",
    );
    return new Response(null, { status: 204 });
  } catch (error) {
    return unexpectedPublicError("Could not record an Ask AI click", error);
  }
}
