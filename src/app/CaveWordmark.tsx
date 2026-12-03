import styles from "./cave-wordmark.module.css";

export default function CaveWordmark() {
  return <span className={styles.wordmark}>
    <svg className={styles.emblem} viewBox="0 0 48 52" fill="none" aria-hidden="true">
      <path d="M5 47V25C5 13 13 5 24 5s19 8 19 20v22" stroke="currentColor" strokeWidth="3" />
      <path d="M13 47V26c0-8 4-13 11-13s11 5 11 13v21" stroke="currentColor" strokeWidth="2" />
      <path d="M21 47V29c0-5 3-8 7-8" stroke="currentColor" strokeWidth="2" />
      <path d="M3 47h42" stroke="currentColor" strokeWidth="3" />
      <circle cx="28" cy="28" r="3" className={styles.light} />
    </svg>
    <span className={styles.lettering}>
      <span className={styles.article}>The</span>
      <span className={styles.name}>Cave</span>
    </span>
  </span>;
}
