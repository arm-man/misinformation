import Link from "next/link";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import PublicHeader from "@/app/PublicHeader";
import MarkdownLinks from "@/app/MarkdownLinks";
import styles from "@/app/public.module.css";
import { loadQuestionDetail, loadSession } from "@/server/session-data";
import { withPublicPageLogging } from "@/server/public-log";
import { findStudent, STUDENT_COOKIE_NAME } from "@/server/students";
import QuestionActions from "./QuestionActions";

export const runtime = "nodejs";

export default async function QuestionPage({ params }: {
  params: Promise<{ sessionId: string; questionId: string }>;
}) {
  const { sessionId, questionId } = await params;
  if (!/^[1-9]\d*$/.test(sessionId) || !/^[1-9]\d*$/.test(questionId) ||
      !Number.isSafeInteger(Number(sessionId)) || !Number.isSafeInteger(Number(questionId))) notFound();
  const key = (await cookies()).get(STUDENT_COOKIE_NAME)?.value;
  const student = await withPublicPageLogging("Loading Question identity failed", () => findStudent(key));
  if (!student) redirect("/");
  const session = await withPublicPageLogging("Loading Question Session failed", () => loadSession(Number(sessionId)));
  if (!session || session.student_id !== student.id) notFound();
  if (session.completed_at === null) redirect(`/sessions/${sessionId}`);
  const question = await withPublicPageLogging("Loading Question details failed", () => loadQuestionDetail(session.id, Number(questionId)));
  if (!question) notFound();

  return <><PublicHeader /><main className={`${styles.main} ${styles.questionMain}`}>
    <nav aria-label="Results navigation">
      <Link className={styles.back} href={`/sessions/${sessionId}`}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
          <path d="m12 5-7 7 7 7M5 12h14" />
        </svg>
        Back to results
      </Link>
    </nav>
    <span className={styles.questionSubject}>{session.title}</span>
    <h1 className={styles.questionTitle}>{question.text}</h1>
    <div className={styles.answerSummary}>
      <div className={`${styles.stat} ${styles.answerBox} ${styles.correctAnswer}`}><span>Correct answer</span><strong className={styles.answerText}>{question.answer}</strong></div>
      <div className={`${styles.stat} ${styles.answerBox} ${question.isCorrect ? styles.correctAnswer : question.isIncorrect ? styles.incorrect : ""}`}><span>Your answer</span><strong className={styles.answerText}>{question.guess}</strong></div>
    </div>
    <hr className={styles.editorialDivider} />
    <div className={styles.editorialContent}>
      <section aria-labelledby="explanation-heading">
        <h2 id="explanation-heading" className={styles.sectionTitle}>Explanation</h2>
        <p className={styles.prose}><MarkdownLinks text={question.explanation} /></p>
      </section>
      <section aria-labelledby="why-it-spreads-heading">
        <h2 id="why-it-spreads-heading" className={styles.sectionTitle}>Why it spreads</h2>
        <p className={styles.prose}><MarkdownLinks text={question.whyItSpreads} /></p>
      </section>
      <section aria-labelledby="sources-heading">
        <h2 id="sources-heading" className={styles.sectionTitle}>Sources</h2>
        <p className={styles.prose}><MarkdownLinks text={question.sources} /></p>
      </section>
    </div>
    <hr className={styles.editorialDivider} />
    <QuestionActions questionId={Number(questionId)} questionText={question.text} choices={question.choices} section="ai" />
    <QuestionActions questionId={Number(questionId)} questionText={question.text} choices={question.choices} section="feedback" />
  </main></>;
}
