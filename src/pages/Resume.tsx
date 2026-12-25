import { Link } from "react-router";
import { educationItems, experienceItems, siteMeta } from "../data/siteContent";
import { personJsonLd } from "../lib/personSchema";
import { SITE_ORIGIN } from "../lib/routeMeta";
import { Page } from "../site/Page";
import { activeProjects, madeProjects } from "../site/status";
import { projectPath } from "../site/themes";
import { oneLine } from "../site/util";
import styles from "../site/embroidery.module.css";

/** An address as people write it: no scheme, no www, no trailing slash. */
const bareUrl = (href: string) => href.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");

/** Spelled out, because a printed or saved copy loses the footer and its links. */
const contact = (
  <>
    <span>{siteMeta.location}</span>
    <a href={siteMeta.emailHref}>{siteMeta.email}</a>
    {[siteMeta.linkedinHref, SITE_ORIGIN].map((href) => (
      <a key={href} href={href} data-print-url>{bareUrl(href)}</a>
    ))}
  </>
);

/** The jobs above already cover the systems built at ADM; the rest is on /projects. */
const selected = [...activeProjects, ...madeProjects].filter((p) => p.featured);

export function Resume() {
  return (
    <Page title={siteMeta.name} eyebrow="Resume" lead={siteMeta.title} contact={contact} actions={
      <button type="button" className={styles.printButton} onClick={() => window.print()}>Print or save as PDF</button>
    }>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: personJsonLd }} />
      <div className={styles.documentSections}>
        <section className={styles.documentSection}>
          <h2 className={styles.expRole}>Summary</h2>
          <p>{siteMeta.summary}</p>
        </section>
        <section className={styles.documentSection}>
          <h2 className={styles.expRole}>Experience</h2>
          <ol className={styles.resumeEntries}>
            {experienceItems.map((item) => (
              <li key={`${item.company}-${item.years}`}>
                <h3 className={styles.expRole}>{item.role}</h3>
                <p className={styles.expWhere}>{item.company}</p>
                <p className={styles.entryMeta}>{item.years}, {item.location}</p>
                <p>{item.summary}</p>
              </li>
            ))}
          </ol>
        </section>
        <section className={styles.documentSection}>
          <h2 className={styles.expRole}>Projects</h2>
          <ul className={styles.resumeProjects}>
            {selected.map((item) => (
              <li key={item.slug}>
                <h3 className={styles.otherHead}><Link to={projectPath(item.slug)}>{item.title}</Link></h3>
                <p className={styles.entryMeta}>{item.category === "Current" ? item.status : item.category}, {item.year}</p>
                <p>{oneLine(item)}</p>
              </li>
            ))}
          </ul>
          <p className={`${styles.more} ${styles.resumeMore}`} data-print-hide><Link to="/projects">All projects</Link></p>
        </section>
        <section className={styles.documentSection}>
          <h2 className={styles.expRole}>Education</h2>
          <ul className={styles.resumeEntries}>
            {educationItems.map((item) => (
              <li key={item.school}>
                <h3 className={styles.expRole}>{item.school}</h3>
                <p className={styles.entryMeta}>{item.years}</p>
                <p>{item.detail}</p>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </Page>
  );
}
