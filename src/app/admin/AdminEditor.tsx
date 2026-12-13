"use client";

import { useState, type FormEvent } from "react";
import type { PoliticalLeaning, Question, QuestionInput, QuestionTitle, Subject } from "@/lib/admin-types";
import { SITE_NAME } from "@/lib/site-branding";
import styles from "./admin.module.css";

const EMPTY_QUESTION: QuestionInput = {
  short_title: "", question_text: "", choice1: "", choice2: "",
  choice3: null, choice4: null, answer: 0,
  explanation: "", why_it_spreads: "", sources: "", is_active: true,
  political_leaning: 0,
};

const POLITICAL_LEANINGS: Record<PoliticalLeaning, { label: string; className: string }> = {
  [-1]: { label: "Blue", className: styles.leaningBlue },
  0: { label: "Neutral", className: styles.leaningNeutral },
  1: { label: "Red", className: styles.leaningRed },
};

type Draft = Omit<QuestionInput, "choice3" | "choice4"> & { choice3: string; choice4: string };

function questionStatistics({ answer, choice_counts }: QuestionTitle): string {
  const [skipped, ...attempts] = choice_counts;
  const attempted = attempts.reduce((total, count) => total + count, 0);
  const correct = choice_counts[answer];
  const percentage = attempted ? `${Math.round(100 * correct / attempted)}%` : "—";
  return `${percentage} (${correct}/${attempted}), ${skipped} skipped`;
}

function draftFrom(question: QuestionInput): Draft {
  return {
    short_title: question.short_title,
    question_text: question.question_text,
    choice1: question.choice1,
    choice2: question.choice2,
    choice3: question.choice3 ?? "",
    choice4: question.choice4 ?? "",
    answer: question.answer,
    explanation: question.explanation,
    why_it_spreads: question.why_it_spreads,
    sources: question.sources,
    is_active: question.is_active,
    political_leaning: question.political_leaning,
  };
}

function hasChanges(draft: Draft, baseline: Draft): boolean {
  return Object.keys(baseline).some((field) =>
    draft[field as keyof Draft] !== baseline[field as keyof Draft]);
}

async function responseError(response: Response): Promise<string> {
  try {
    const body = await response.json();
    return body.error?.message ?? "The request failed. Please try again.";
  } catch {
    return "The request failed. Please try again.";
  }
}

export default function AdminEditor({ subjects: initialSubjects, initialQuestionTitles }: {
  subjects: Subject[];
  initialQuestionTitles: QuestionTitle[];
}) {
  const [subjects, setSubjects] = useState(initialSubjects);
  const [savingSubjectId, setSavingSubjectId] = useState<number | null>(null);
  const [subjectStatus, setSubjectStatus] = useState("");
  const [questionTitles, setQuestionTitles] = useState(initialQuestionTitles);
  const [subjectId, setSubjectId] = useState<number | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [position, setPosition] = useState(-1);
  const [draft, setDraft] = useState<Draft>(draftFrom(EMPTY_QUESTION));
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);

  const isNew = position === questions.length;
  const currentQuestion = position >= 0 && !isNew ? questions[position] : null;
  const baseline = draftFrom(currentQuestion ?? EMPTY_QUESTION);
  const isDirty = hasChanges(draft, baseline);
  const isLocked = pending || isDirty || saveFailed;
  const statistics = [
    { label: "Total subjects", value: subjects.length },
    { label: "Total questions", value: questionTitles.filter((question) => question.is_active).length },
  ];
  const subjectGroups = subjects.map((subject) => ({
    subject,
    titles: questionTitles.filter((question) => question.subject_id === subject.id),
  })).sort((first, second) => second.titles.length - first.titles.length
    || first.subject.title.localeCompare(second.subject.title));

  function showPosition(nextPosition: number) {
    setPosition(nextPosition);
    setDraft(draftFrom(questions[nextPosition] ?? EMPTY_QUESTION));
    setError("");
    setSaveFailed(false);
  }

  function backToQuestions() {
    setSubjectId(null);
    setQuestions([]);
    setPosition(-1);
    setDraft(draftFrom(EMPTY_QUESTION));
    setError("");
  }

  async function openQuestion(subjectId: number, questionId: number | null) {
    if (isLocked) return;
    setError("");
    setSubjectStatus("");
    setPending(true);
    try {
      const response = await fetch(`/api/admin/subjects/${subjectId}/questions`, { cache: "no-store" });
      if (!response.ok) {
        setError(await responseError(response));
        return;
      }
      const loaded: Question[] = await response.json();
      const nextPosition = questionId === null
        ? loaded.length
        : loaded.findIndex((question) => question.id === questionId);
      if (nextPosition === -1) {
        setError("That Question is no longer available. Please reload the page.");
        return;
      }
      setSubjectId(subjectId);
      setQuestions(loaded);
      setPosition(nextPosition);
      setDraft(draftFrom(loaded[nextPosition] ?? EMPTY_QUESTION));
    } catch {
      setError("Could not load Questions. Please try again.");
    } finally {
      setPending(false);
    }
  }

  function changeText(field: keyof Draft, value: string) {
    setDraft((current) => ({ ...current, [field]: value }));
    setError("");
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isDirty || pending || !subjectId) return;
    setPending(true);
    setError("");
    const url = isNew
      ? `/api/admin/subjects/${subjectId}/questions`
      : `/api/admin/questions/${currentQuestion?.id}`;
    try {
      const response = await fetch(url, {
        method: isNew ? "POST" : "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft),
      });
      if (!response.ok) {
        setError(await responseError(response));
        setSaveFailed(true);
        return;
      }
      const saved: Question = await response.json();
      // Keep the directory current when returning from the editor.
      setQuestionTitles((current) => [
        ...current.filter((question) => question.id !== saved.id),
        {
          id: saved.id, subject_id: saved.subject_id, short_title: saved.short_title,
          is_active: saved.is_active, political_leaning: saved.political_leaning,
          answer: saved.answer,
          choice_counts: current.find((question) => question.id === saved.id)?.choice_counts ?? [0, 0, 0, 0, 0],
        },
      ].sort((first, second) => first.id - second.id));
      if (isNew) {
        setQuestions((current) => [...current, saved]);
        setPosition(questions.length);
      } else {
        setQuestions((current) => current.map((question) => question.id === saved.id ? saved : question));
      }
      setDraft(draftFrom(saved));
      setSaveFailed(false);
    } catch {
      setError("Could not save the Question. Please try again.");
      setSaveFailed(true);
    } finally {
      setPending(false);
    }
  }

  async function changeSubjectActive(subject: Subject, isActive: boolean) {
    if (isLocked) return;
    setPending(true);
    setSavingSubjectId(subject.id);
    setSubjectStatus("");
    setError("");
    setSubjects((current) => current.map((item) =>
      item.id === subject.id ? { ...item, is_active: isActive } : item));
    let saved = false;
    try {
      const response = await fetch(`/api/admin/subjects/${subject.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_active: isActive }),
      });
      if (!response.ok) {
        setError(await responseError(response));
        return;
      }
      saved = true;
      setSubjectStatus(`${subject.title}: ${isActive ? "active" : "inactive"} saved.`);
    } catch {
      setError("Could not save the Subject status. Please try again.");
    } finally {
      // Restore the last saved checkbox value when the update is not confirmed.
      if (!saved) setSubjects((current) => current.map((item) =>
        item.id === subject.id ? subject : item));
      setSavingSubjectId(null);
      setPending(false);
    }
  }

  async function signOut() {
    if (pending) return;
    setPending(true);
    try {
      const response = await fetch("/api/admin/logout", { method: "POST" });
      if (!response.ok) {
        setError(await responseError(response));
        return;
      }
      window.location.replace("/admin");
    } catch {
      setError("Could not sign out. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <main className={styles.shell}>
      <div className={styles.panel}>
        <header className={styles.header}>
          <div>
            <p className={styles.eyebrow}>{SITE_NAME}</p>
            <h1>Administration</h1>
          </div>
          <button type="button" className={styles.secondary} onClick={signOut} disabled={pending}>Sign out</button>
        </header>

        {error && <p className={styles.error} role="alert">{error}</p>}
        {subjectStatus && <p className={styles.muted} role="status">{subjectStatus}</p>}
        {pending && savingSubjectId === null && position === -1 && <p className={styles.muted}>Loading Questions…</p>}

        {!subjectId && (
          <section className={styles.directory} aria-label="Questions by Subject">
            {subjectGroups.map(({ subject, titles }) => {
              // Keep inactive Questions available to edit, but exclude them from subject counts.
              const activeTitles = titles.filter((question) => question.is_active);
              const blueCount = activeTitles.filter((question) => question.political_leaning === -1).length;
              const redCount = activeTitles.filter((question) => question.political_leaning === 1).length;
              return (
                <section key={subject.id} className={styles.subjectGroup} aria-labelledby={`subject-${subject.id}`}>
                  <div className={styles.subjectHeading}>
                    <h2 id={`subject-${subject.id}`}>
                      {subject.title}
                      <span className={styles.questionCount}>
                        {" — "}{activeTitles.length}{" "}
                        <span role="img" aria-label={`${blueCount} Blue, ${redCount} Red`}>
                          (<span className={styles.leaningBlue}>{blueCount}</span>/<span className={styles.leaningRed}>{redCount}</span>)
                        </span>{" "}
                        {activeTitles.length === 1 ? "question" : "questions"},{" "}
                        {subject.completed_sessions} {subject.completed_sessions === 1 ? "session" : "sessions"} completed
                      </span>
                    </h2>
                    <div className={styles.checkboxRow}>
                      <input id={`subject-active-${subject.id}`} type="checkbox" checked={subject.is_active}
                        disabled={isLocked} aria-label={`${subject.title}: is_active`}
                        onChange={(event) => void changeSubjectActive(subject, event.target.checked)} />
                      <label htmlFor={`subject-active-${subject.id}`}>is_active</label>
                      {savingSubjectId === subject.id && <span className={styles.muted} role="status">Saving…</span>}
                    </div>
                  </div>
                  {titles.length === 0 ? (
                    <div className={styles.navigation}>
                      <p className={styles.muted}>No Questions yet.</p>
                      <button type="button" className={styles.secondary} disabled={isLocked}
                        onClick={() => void openQuestion(subject.id, null)}>Add question</button>
                    </div>
                  ) : (
                    <ul className={styles.questionList}>
                      {titles.map((question) => (
                        <li key={question.id}>
                          <button type="button"
                            className={`${styles.questionTitle} ${question.is_active ? "" : styles.inactiveQuestionTitle}`}
                            disabled={isLocked}
                            onClick={() => void openQuestion(subject.id, question.id)}>
                            <span className={`${styles.leaningBox} ${POLITICAL_LEANINGS[question.political_leaning].className}`}
                              role="img" aria-label={`Political leaning: ${POLITICAL_LEANINGS[question.political_leaning].label}`}
                              title={`Political leaning: ${POLITICAL_LEANINGS[question.political_leaning].label}`} />
                            <span>
                              <span className={styles.titleText}>{question.short_title}</span>{" "}
                              <span className={styles.questionStats}>{questionStatistics(question)}</span>
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              );
            })}
          </section>
        )}

        {subjectId !== null && (
          <form onSubmit={save}>
            <div className={styles.sectionHeading}>
              <button type="button" className={styles.secondary} disabled={isLocked}
                onClick={backToQuestions}>Back to questions</button>
              <div>
                <p className={styles.eyebrow}>{isNew ? "New Question" : `Question ${position + 1} of ${questions.length}`}</p>
                <h2>{isNew ? "Create a Question" : "Edit Question"}</h2>
              </div>
              <span className={styles.badge}>{isNew ? "Unsaved row" : `ID ${currentQuestion?.id}`}</span>
            </div>

            <div className={styles.grid}>
              <div className={styles.field}>
                <label htmlFor="question-id">ID</label>
                <input id="question-id" value={currentQuestion?.id ?? "Assigned on save"} readOnly />
              </div>
              <div className={styles.field}>
                <label htmlFor="subject-id">Subject ID</label>
                <input id="subject-id" value={subjectId} readOnly />
              </div>
              <TextField label="Short title" field="short_title" value={draft.short_title} onChange={changeText} />
              <div className={styles.field}>
                <label htmlFor="political-leaning">Truth politically favors</label>
                <select id="political-leaning" value={draft.political_leaning} onChange={(event) => {
                  const leaning = Number(event.target.value);
                  if (leaning !== -1 && leaning !== 0 && leaning !== 1) return;
                  setDraft((current) => ({ ...current, political_leaning: leaning }));
                  setError("");
                }}>
                  <option value={-1}>Blue (-1)</option>
                  <option value={0}>Neutral (0)</option>
                  <option value={1}>Red (1)</option>
                </select>
              </div>
              <TextField label="Question text" field="question_text" value={draft.question_text} onChange={changeText} multiline />
              <TextField label="Choice 1" field="choice1" value={draft.choice1} onChange={changeText} />
              <TextField label="Choice 2" field="choice2" value={draft.choice2} onChange={changeText} />
              <TextField label="Choice 3 (optional)" field="choice3" value={draft.choice3} onChange={changeText} />
              <TextField label="Choice 4 (optional)" field="choice4" value={draft.choice4} onChange={changeText} />
              <div className={styles.field}>
                <label htmlFor="answer">Answer</label>
                <select id="answer" value={draft.answer} onChange={(event) => {
                  setDraft((current) => ({ ...current, answer: Number(event.target.value) }));
                  setError("");
                }}>
                  <option value={0}>Select the correct Choice</option>
                  {[1, 2, 3, 4].map((number) => <option key={number} value={number}>Choice {number}</option>)}
                </select>
              </div>
              <TextField label="Explanation" field="explanation" value={draft.explanation} onChange={changeText} multiline />
              <TextField label="Why it spreads" field="why_it_spreads" value={draft.why_it_spreads} onChange={changeText} multiline />
              <TextField label="Sources" field="sources" value={draft.sources} onChange={changeText} multiline />
              <div className={styles.checkboxRow}>
                <input id="is-active" type="checkbox" checked={draft.is_active} onChange={(event) => {
                  setDraft((current) => ({ ...current, is_active: event.target.checked }));
                  setError("");
                }} />
                <label htmlFor="is-active">Active for new Sessions</label>
              </div>
            </div>

            <div className={styles.actions}>
              <div className={styles.navigation}>
                <button type="button" className={styles.secondary} disabled={isLocked || (isNew ? questions.length === 0 : position === 0)}
                  onClick={() => showPosition(isNew ? questions.length - 1 : position - 1)}>Previous</button>
                <button type="button" className={styles.secondary} disabled={isLocked || isNew}
                  onClick={() => showPosition(position + 1)}>Next</button>
              </div>
              <div className={styles.navigation}>
                <button type="button" className={styles.secondary} disabled={(!isDirty && !saveFailed) || pending}
                  onClick={() => { setDraft(baseline); setError(""); setSaveFailed(false); }}>Cancel</button>
                <button type="submit" disabled={!isDirty || pending}>{pending ? "Saving…" : "Save"}</button>
              </div>
            </div>
          </form>
        )}

        {!subjectId && (
          <section className={styles.statistics} aria-labelledby="admin-statistics">
            <h2 id="admin-statistics">Statistics</h2>
            <dl className={styles.statisticsGrid}>
              {statistics.map(({ label, value }) => (
                <div key={label} className={styles.statistic}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}
      </div>
    </main>
  );
}

function TextField({ label, field, value, onChange, multiline = false }: {
  label: string;
  field: keyof Draft;
  value: string;
  onChange: (field: keyof Draft, value: string) => void;
  multiline?: boolean;
}) {
  return (
    <div className={`${styles.field} ${multiline ? styles.wide : ""}`}>
      <label htmlFor={field}>{label}</label>
      {multiline
        ? <textarea id={field} value={value} rows={4} onChange={(event) => onChange(field, event.target.value)} />
        : <input id={field} value={value} onChange={(event) => onChange(field, event.target.value)} />}
    </div>
  );
}
