import { cookies } from "next/headers";
import { getLandingData } from "@/server/landing-data";
import { writePublicLog } from "@/server/public-log";
import { STUDENT_COOKIE_NAME } from "@/server/students";
import type { LandingSubject } from "@/lib/landing-types";
import { SITE_BRANDING, SITE_MODE, SITE_NAME } from "@/lib/site-branding";
import CaveWordmark from "./CaveWordmark";
import EmailForm from "./EmailForm";
import ShareLink from "./ShareLink";
import SubjectList from "./SubjectList";
import styles from "./page.module.css";

export const runtime = "nodejs";

export default async function Home({ searchParams }: { searchParams: Promise<{ emailSaved?: string }> }) {
  const key = (await cookies()).get(STUDENT_COOKIE_NAME)?.value;
  let subjects: LandingSubject[] = [];
  let hasEmail = false;
  let loadFailed = false;
  try {
    const data = await getLandingData(key);
    subjects = data.subjects;
    hasEmail = data.hasEmail;
  } catch (error) {
    const kind = error instanceof Error ? error.name : "UnknownError";
    await writePublicLog(`Could not load the home page. Error type: ${kind}.`, "error");
    loadFailed = true;
  }
  const emailSaved = (await searchParams).emailSaved === "1";

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        {/* A full navigation reloads the Landing Page when its wordmark is clicked here. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/" className={styles.wordmark} aria-label={`${SITE_BRANDING.firstLine} ${SITE_BRANDING.secondLine} home`}>
          {SITE_MODE === "the-cave" ? <CaveWordmark /> : <>
            <span className={styles.wordmarkIcon} aria-hidden="true">?</span>
            <span>{SITE_BRANDING.firstLine} <strong>{SITE_BRANDING.secondLine}</strong></span>
          </>}
        </a>
      </header>

      <main>
        {emailSaved && hasEmail && <p className={styles.savedNotice} role="status">Your email has been saved. We’ll notify you when new subjects are available.</p>}
        <section className={styles.hero} aria-labelledby="hero-title">
          <div className={styles.heroCopy}>
            <span className={styles.eyebrow}>A closer look at what we believe</span>
            <h1 id="hero-title">Can <em>you</em> identify fake news?</h1>
            <p>In our age of social media, misinformation spreads. Repeated by influencers, journalists, and political leaders, falsehoods can become widely accepted as facts. Yet many of the people who have been misled are convinced that they know the truth. Surely you&apos;re not one of them. Or are you?</p>
          </div>
          <div className={styles.heroArt} aria-hidden="true">
            <div className={styles.artCircleOuter}><div className={styles.artCircleMiddle}><div className={styles.artCircleInner}>?</div></div></div>
            <span className={styles.artCaption}>Notice. Reflect. Learn.</span>
          </div>
        </section>

        <section id="examinations" className={styles.examinations} aria-labelledby="examinations-title">
          <div className={styles.sectionHeading}>
            <div>
              <span className={styles.eyebrow}>Begin your examination</span>
              <h2 id="examinations-title">Choose a subject</h2>
            </div>
            <p>Test your knowledge of common misconceptions. Your progress is saved automatically.</p>
          </div>
          {loadFailed ? <p className={styles.loadError} role="alert">Examinations are temporarily unavailable. Please try again shortly.</p> : <SubjectList subjects={subjects} />}
        </section>

        {!loadFailed && !hasEmail && <EmailForm showEyebrow={false} />}
        <ShareLink afterEmail={!loadFailed && !hasEmail} />

        <section id="about" className={styles.about} aria-labelledby="about-title">
          <div className={styles.aboutCopy}>
            <span className={styles.eyebrow}>The reason behind this</span>
            <figure className={styles.aboutQuote}>
              <blockquote>
                <h2 id="about-title"><em>“We fight with one another about shadows only.”</em></h2>
              </blockquote>
              <figcaption>— Plato, <em>Republic</em>, Book VII</figcaption>
            </figure>
            <p>We encounter claims every day through conversations, headlines, and the media we trust. Some sound convincing because they fit what we already think. Others are repeated so often that we stop questioning them.</p>
            <p>{SITE_NAME} is a place to test those assumptions with questions about commonly held misconceptions, especially in news and social media. The goal is curiosity, not a score to define you.</p>
            <p>Changing our minds is rarely easy. But facts matter, especially when we take the time to examine the sources, consider the context, and question what we thought we knew. That is why every examination is an invitation to look again.</p>
          </div>
        </section>
      </main>

      <footer className={styles.footer}><span>{SITE_NAME}</span><span>A little more curiosity, a little less certainty.</span></footer>
    </div>
  );
}
