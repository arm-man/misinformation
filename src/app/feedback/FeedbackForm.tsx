"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { isValidEmail, MAX_EMAIL_LENGTH } from "@/lib/email";
import styles from "@/app/public.module.css";
import feedbackStyles from "./feedback.module.css";

export default function FeedbackForm({ isGuest, returnTo }: { isGuest: boolean; returnTo: string }) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [email, setEmail] = useState("");
  const [pending, setPending] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");
  const emailIsValid = !email.trim() || isValidEmail(email.trim());
  const submitLabel = isGuest && !email.trim() ? "Submit anonymously" : "Submit";

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (message.trim().length < 5 || !emailIsValid || pending) return;
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/feedback", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: message.trim(), ...(email.trim() ? { email: email.trim() } : {}) }),
      });
      if (!response.ok) throw new Error("Feedback could not be saved. Please try again.");
      setSubmitted(true);
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Feedback could not be saved. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return <>
    {submitted ? <p className={styles.success} role="status">Thank you for your feedback.</p> :
      <form className={`${styles.panel} ${feedbackStyles.form}`} onSubmit={submit} aria-busy={pending}>
        <div className={feedbackStyles.field}>
          <label htmlFor="general-feedback" className={feedbackStyles.label}>Your feedback</label>
          <textarea id="general-feedback" name="message" className={`${styles.feedbackArea} ${feedbackStyles.message}`} placeholder="Share your thoughts or suggestions..." required minLength={5} disabled={pending} value={message} onChange={(event) => setMessage(event.target.value)} />
        </div>
        {isGuest && <div className={feedbackStyles.field}>
          <label htmlFor="feedback-email" className={feedbackStyles.label}>Email address <span className={feedbackStyles.optional}>(optional)</span></label>
          <input id="feedback-email" name="email" type="email" autoComplete="email" className={feedbackStyles.email} placeholder="name@example.com" aria-describedby="feedback-email-hint" maxLength={MAX_EMAIL_LENGTH} disabled={pending} value={email} onChange={(event) => setEmail(event.target.value)} />
          <p id="feedback-email-hint" className={feedbackStyles.hint}>Add an email address to receive feedback on your question or topic suggestion.</p>
        </div>}
        <div className={feedbackStyles.action}><button className={styles.button} type="submit" disabled={message.trim().length < 5 || !emailIsValid || pending} title={submitLabel}>
          {pending ? "Submitting…" : submitLabel}
        </button></div>
        {error && <p className={styles.error} role="alert">{error}</p>}
      </form>}
    <nav className={feedbackStyles.navigation} aria-label="Return navigation">
      <Link className={styles.back} href={returnTo}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
          <path d="m12 5-7 7 7 7M5 12h14" />
        </svg>
        Go back
      </Link>
    </nav>
  </>;
}
