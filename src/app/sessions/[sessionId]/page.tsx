import Link from "next/link";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import PublicHeader from "@/app/PublicHeader";
import EmailForm from "@/app/EmailForm";
import styles from "@/app/public.module.css";
import { loadExaminationQuestions, loadResultQuestions, loadSession } from "@/server/session-data";
import { withPublicPageLogging } from "@/server/public-log";
import { findStudent, STUDENT_COOKIE_NAME } from "@/server/students";
import Examination from "./Examination";
import ExaminationGuidelines from "./ExaminationGuidelines";
import sessionStyles from "./session.module.css";

export const runtime = "nodejs";

export default async function SessionPage({ params, searchParams }: {
  params: Promise<{ sessionId: string }>;
  searchParams: Promise<{ emailSaved?: string }>;
}) {
  const { sessionId: rawId } = await params;
  if (!/^[1-9]\d*$/.test(rawId) || !Number.isSafeInteger(Number(rawId))) notFound();
  const key = (await cookies()).get(STUDENT_COOKIE_NAME)?.value;
  const student = await withPublicPageLogging("Could not look up the student for the examination page", () => findStudent(key));
  if (!student) redirect("/");
  const session = await withPublicPageLogging("Could not load the examination details", () => loadSession(Number(rawId)));
  if (!session || session.student_id !== student.id) notFound();

  if (session.completed_at === null) {
    // Keep the acknowledgement separate from Question loading, including on resumed Sessions.
    if (!student.guidelines_read) {
      return <><PublicHeader /><main className={`${styles.main} ${sessionStyles.examinationMain}`}>
        <ExaminationGuidelines />
      </main></>;
    }
    const questions = await withPublicPageLogging("Could not load the examination questions", () => loadExaminationQuestions(session.id));
    return <><PublicHeader /><main className={`${styles.main} ${sessionStyles.examinationMain}`}>
      <Examination sessionId={session.id} title={session.title} initialQuestions={questions} />
    </main></>;
  }

  const questions = await withPublicPageLogging("Could not load the examination results", () => loadResultQuestions(session.id));
  const correct = questions.filter((question) => question.guess === question.answer).length;
  const skipped = questions.filter((question) => question.guess === 0).length;
  const incorrect = questions.length - correct - skipped;
  const saved = (await searchParams).emailSaved === "1";
  return <><PublicHeader /><main className={`${styles.main} ${sessionStyles.examinationMain}`}>
    <section className={`${sessionStyles.summaryCard} ${sessionStyles.resultsSummary}`} aria-labelledby="results-subject">
      <span className={`${styles.eyebrow} ${sessionStyles.resultsEyebrow}`}>Examination complete</span>
      <h1 id="results-subject" className={sessionStyles.resultsTitle}>{session.title}</h1>
      <dl className={sessionStyles.resultsStats}>
        <div><dt>Correct</dt><dd>{correct}</dd></div>
        <div><dt>Incorrect</dt><dd className={sessionStyles.incorrectCount}>{incorrect}</dd></div>
        <div><dt>Skipped</dt><dd>{skipped}</dd></div>
      </dl>
      <p className={sessionStyles.resultsDate}>Completed {new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" }).format(session.completed_at)}</p>
    </section>
    <section aria-label="Examination answers">
      <div className={styles.tableWrap}><table className={`${styles.table} ${sessionStyles.resultsTable}`}>
        <thead><tr><th>Question</th><th>Answer</th><th>Guess</th></tr></thead>
        <tbody>{questions.map((question) => {
          const href = `/sessions/${session.id}/questions/${question.id}`;
          const guess = question.guess === 0 ? "Skipped" : question.guess === null ? "Not answered" : question.choices[question.guess - 1];
          const wrong = question.guess !== null && question.guess !== 0 && question.guess !== question.answer;
          return <tr key={question.id} className={wrong ? styles.incorrect : undefined}>
            <td><Link href={href}>{question.shortTitle}</Link></td>
            <td><Link href={href}>{question.choices[question.answer - 1]}</Link></td>
            <td><Link href={href}>{guess}</Link></td>
          </tr>;
        })}</tbody>
        <tfoot><tr><td colSpan={3} className={sessionStyles.resultsFooter}>
          <em className={sessionStyles.resultsFooterWide}>Select any question to view its explanation and sources.</em>
          <em className={sessionStyles.resultsFooterNarrow}>Select a question to review its explanation.</em>
        </td></tr></tfoot>
      </table></div>
    </section>
    {saved && <p className={styles.success} role="status">Your email has been saved. We’ll notify you when new subjects are available.</p>}
    {!student.email && <EmailForm returnTo={`/sessions/${session.id}`} showEyebrow={false} variant="results" />}
    <section className={`${styles.panel} ${sessionStyles.resultsFeedback}`}>
      <h2 className={styles.sectionTitle}>Help us improve</h2>
      <p className={styles.lead}>Share your thoughts on this examination or suggest a new topic.</p>
      <div className={sessionStyles.resultsFeedbackAction}><Link className={styles.button} href={`/feedback?returnTo=${encodeURIComponent(`/sessions/${session.id}`)}`}>Give feedback</Link></div>
    </section>
  </main></>;
}
