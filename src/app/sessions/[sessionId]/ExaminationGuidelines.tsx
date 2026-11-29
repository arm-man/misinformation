"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import publicStyles from "@/app/public.module.css";
import styles from "./session.module.css";

export default function ExaminationGuidelines() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function proceed(): Promise<void> {
    if (pending) return;
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/student/guidelines", { method: "POST" });
      if (!response.ok) throw new Error("Could not save your acknowledgement. Please try again.");
      // Reload server data only after saving, so a failed acknowledgement never reveals Questions.
      router.refresh();
    } catch {
      setError("Could not save your acknowledgement. Please try again.");
      setPending(false);
    }
  }

  return <section className={styles.summaryCard} aria-labelledby="guidelines-heading">
    <h1 id="guidelines-heading" className={publicStyles.sectionTitle}>About Our Questions</h1>
    <p className={publicStyles.prose}>Questions are designed to be clear and straightforward, without intentional ambiguity or deception. We strive to present facts and statistics in their proper context and avoid cherry-picked data that could lead to misleading conclusions. When answering true/false questions, consider whether the statement is substantively true or false rather than focusing on minor technicalities. There are no trick questions.</p>
    {error && <p className={publicStyles.error} role="alert">{error}</p>}
    <button type="button" className={publicStyles.button} disabled={pending} onClick={proceed}>{pending ? "Saving…" : "Continue"}</button>
  </section>;
}
