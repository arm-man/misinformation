"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./page.module.css";

export default function ShareLink({ afterEmail }: { afterEmail: boolean }) {
  const [message, setMessage] = useState("");
  const timeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timeout.current) clearTimeout(timeout.current);
  }, []);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(new URL("/", window.location.origin).href);
      setMessage("Link copied!");
    } catch {
      setMessage("Could not copy the link. Please try again.");
    }
    if (timeout.current) clearTimeout(timeout.current);
    timeout.current = setTimeout(() => setMessage(""), 3000);
  }

  return <section className={`${styles.shareSection} ${afterEmail ? styles.shareAfterEmail : ""}`} aria-labelledby="share-title">
    <div>
      <span className={styles.eyebrow}>Pass it along</span>
      <h2 id="share-title">How well would your friends do?</h2>
    </div>
    <div className={styles.shareActions}>
      <button className={styles.shareButton} type="button" onClick={copyLink}>
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="m8.6 10.5 6.8-4m-6.8 7 6.8 4" />
          <circle cx="6" cy="12" r="3" />
          <circle cx="18" cy="5" r="3" />
          <circle cx="18" cy="19" r="3" />
        </svg>
        Share
      </button>
      <span className={styles.shareStatus} role="status" aria-live="polite">{message}</span>
    </div>
  </section>;
}
