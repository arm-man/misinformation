"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { isValidEmail, MAX_EMAIL_LENGTH } from "@/lib/email";
import styles from "./page.module.css";

export default function EmailForm({ returnTo = "/", showEyebrow = true, variant = "default" }: { returnTo?: string; showEyebrow?: boolean; variant?: "default" | "results" }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isValidEmail(email.trim()) || pending) return;
    setPending(true);
    setMessage("");
    try {
      const response = await fetch("/api/student/email", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      if (!response.ok) throw new Error("Could not save your email. Please try again.");
      router.replace(`${returnTo}?emailSaved=1`);
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : "Could not save your email. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return <section className={`${styles.emailSection} ${returnTo !== "/" ? styles.emailCompact : ""} ${variant === "results" ? styles.resultsEmail : ""}`} aria-labelledby="email-title">
    <div>
      {showEyebrow && <span className={styles.eyebrow}>Stay connected</span>}
      <h2 id="email-title">Save your results</h2>
      <p>{variant === "results" ? "Save your examination results and track your progress over time." : "Enter your email address to save your examination results."}</p>
    </div>
    <div>
      <form className={styles.emailForm} onSubmit={submit}>
        <input aria-label="Email address" type="email" autoComplete="email" placeholder="Your email address" value={email} maxLength={MAX_EMAIL_LENGTH} onChange={(event) => setEmail(event.target.value)} required />
        <button type="submit" disabled={!isValidEmail(email.trim()) || pending}>{pending ? "Saving…" : variant === "results" ? "Save results" : "Submit"}</button>
      </form>
      {(variant === "results" || returnTo === "/") && <p className={styles.emailPrivacy}>
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="5" y="10" width="14" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></svg>
        <span>Your email will never be shared or sold.</span>
      </p>}
      {message && <p className={styles.emailMessage} role="alert">{message}</p>}
    </div>
  </section>;
}
