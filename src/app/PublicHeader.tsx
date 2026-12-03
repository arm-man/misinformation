import { SITE_BRANDING, SITE_MODE } from "@/lib/site-branding";
import CaveWordmark from "./CaveWordmark";
import styles from "./public.module.css";

export default function PublicHeader() {
  return <header className={styles.header}>
    {/* A full navigation refreshes the Student's Subject statuses on the Landing Page. */}
    {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
    <a href="/" className={styles.wordmark} aria-label={`${SITE_BRANDING.firstLine} ${SITE_BRANDING.secondLine} home`}>
      {SITE_MODE === "the-cave" ? <CaveWordmark /> : <>
        <span className={styles.mark} aria-hidden="true">?</span>
        <span>{SITE_BRANDING.firstLine} <strong>{SITE_BRANDING.secondLine}</strong></span>
      </>}
    </a>
  </header>;
}
