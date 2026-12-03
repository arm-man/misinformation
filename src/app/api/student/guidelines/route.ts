import { cookies } from "next/headers";
import { apiError, unexpectedPublicError } from "@/server/public-log";
import { acknowledgeStudentGuidelines, findStudent, STUDENT_COOKIE_NAME } from "@/server/students";

export const runtime = "nodejs";

export async function POST(): Promise<Response> {
  try {
    const student = await findStudent((await cookies()).get(STUDENT_COOKIE_NAME)?.value);
    if (!student) return apiError(401, "STUDENT_REQUIRED", "Start an examination first.");
    await acknowledgeStudentGuidelines(student.id);
    return new Response(null, { status: 200 });
  } catch (error) {
    return unexpectedPublicError("Could not save the student's acknowledgement of the guidelines", error);
  }
}
