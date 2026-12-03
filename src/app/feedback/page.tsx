import { cookies } from "next/headers";
import PublicHeader from "@/app/PublicHeader";
import styles from "@/app/public.module.css";
import { findStudent, STUDENT_COOKIE_NAME } from "@/server/students";
import { withPublicPageLogging } from "@/server/public-log";
import FeedbackForm from "./FeedbackForm";
import feedbackStyles from "./feedback.module.css";

export const runtime = "nodejs";

export default async function FeedbackPage({ searchParams }: { searchParams: Promise<{ returnTo?: string | string[] }> }) {
  const key = (await cookies()).get(STUDENT_COOKIE_NAME)?.value;
  const student = await withPublicPageLogging("Could not look up the student for the feedback page", () => findStudent(key));
  const { returnTo: requestedReturnTo } = await searchParams;
  // Only return to a results route; a direct visit falls back to the Landing Page.
  const returnTo = typeof requestedReturnTo === "string" && /^\/sessions\/[1-9]\d*$/.test(requestedReturnTo) ? requestedReturnTo : "/";
  return <><PublicHeader /><main className={`${styles.main} ${feedbackStyles.main}`}>
    <div className={feedbackStyles.content}>
      <h1 className={`${styles.eyebrow} ${feedbackStyles.heading}`}>Your thoughts matter</h1>
      <p className={`${styles.lead} ${feedbackStyles.intro}`}>Help us improve the examination. Share what worked, what could be clearer, or what topics you would like to see next.</p>
      <FeedbackForm isGuest={!student?.email} returnTo={returnTo} />
    </div>
  </main></>;
}
