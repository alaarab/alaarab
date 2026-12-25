/**
 * A real screenshot, untouched, on a cream mat sewn to the linen: a running-stitch
 * border, a cross-stitch tacking each corner, a soft shadow, and a caption below.
 */
import { type CSSProperties, type ReactNode, useEffect, useState } from "react";
import { Enlarge } from "./Enlarge";
import { LabelStitch, thread, useSewIn } from "./stitch";
import type { Shot, Step, Video } from "./visuals";
import styles from "./embroidery.module.css";

function Tack({ at, c }: { at: "tl" | "tr" | "bl" | "br"; c: string }) {
  return (
    <svg viewBox="0 0 10 10" className={styles.tack} data-at={at} aria-hidden="true" focusable="false">
      <g strokeLinecap="round" strokeWidth="1.5">
        <g stroke="rgba(59,43,31,.3)" transform="translate(0.5 0.6)">
          <line x1="2" y1="2" x2="8" y2="8" />
          <line x1="8" y1="2" x2="2" y2="8" />
        </g>
        <g stroke={c}>
          <line x1="2" y1="2" x2="8" y2="8" />
          <line x1="8" y1="2" x2="2" y2="8" />
        </g>
      </g>
    </svg>
  );
}

/** The cream mat with its stitched border and corner tacks. */
function Mat({ c, children, className }: { c: string; children: ReactNode; className?: string }) {
  return (
    <div className={[styles.mat, className].filter(Boolean).join(" ")}>
      <LabelStitch c={c} />
      {(["tl", "tr", "bl", "br"] as const).map((k) => (
        <Tack key={k} at={k} c={c} />
      ))}
      {children}
    </div>
  );
}

export function Mounted({ shot, eager = false, c = thread.walnut }: { shot: Shot; eager?: boolean; c?: string }) {
  return (
    <figure className={styles.mount} data-phone={shot.phone ? "" : undefined} style={{ "--ratio": `${shot.w} / ${shot.h}` } as CSSProperties}>
      <Mat c={c}>
        <Enlarge shot={shot} eager={eager} />
      </Mat>
      <figcaption className={styles.caption}>{shot.caption}</figcaption>
    </figure>
  );
}

/** One or more shots: phone screens sit side by side, desktop shots stack. */
export function Shots({ shots, eager = false, c }: { shots: Shot[]; eager?: boolean; c?: string }) {
  if (!shots.length) return null;
  if (shots[0].phone) {
    return (
      <div className={styles.phoneRow} data-count={shots.length}>
        {shots.map((s, k) => (
          <Mounted key={s.src} shot={s} eager={eager && k === 0} c={c} />
        ))}
      </div>
    );
  }
  return (
    <div className={styles.shotStack}>
      {shots.map((s, k) => (
        <Mounted key={s.src} shot={s} eager={eager && k === 0} c={c} />
      ))}
    </div>
  );
}

/** A small mounted thumbnail for the home page lists. */
export function Thumb({ shot, src, c = thread.walnut }: { shot: Shot; src: string; c?: string }) {
  return (
    <div className={styles.thumb} data-phone={shot.phone ? "" : undefined} style={{ "--ratio": `${shot.w} / ${shot.h}` } as CSSProperties}>
      <Mat c={c} className={styles.thumbMat}>
        <img src={src} alt="" width={shot.w} height={shot.h} loading="lazy" decoding="async" className={styles.shot} />
      </Mat>
    </div>
  );
}

/** A real video, muted, on the same mat. It never plays by itself. */
export function MountedVideo({ video, c = thread.walnut }: { video: Video; c?: string }) {
  return (
    <figure className={styles.mount} data-phone={video.phone ? "" : undefined} style={{ "--ratio": `${video.w} / ${video.h}` } as CSSProperties}>
      <Mat c={c}>
        <video className={styles.shot} src={video.src} poster={video.poster} width={video.w} height={video.h} muted playsInline loop controls preload="none" aria-label={video.label} />
      </Mat>
      <figcaption className={styles.caption}>{video.caption}</figcaption>
    </figure>
  );
}

const STEP_MS = 5000;

/**
 * Walks through a product in two to four real screenshots, one caption per step,
 * with a soft stitched ring on the part being described. It starts when it scrolls
 * into view and can be paused; choosing a caption shows its step and pauses there.
 * With reduced motion it is a plain list of captioned screenshots.
 */
export function Explainer({ steps, c = thread.walnut, label }: { steps: Step[]; c?: string; label: string }) {
  const [ref, inView] = useSewIn<HTMLElement>();
  const [current, setCurrent] = useState(0);
  const [paused, setPaused] = useState(false);
  const pause = () => setPaused(true);
  const n = steps.length;
  const first = steps[0];

  useEffect(() => {
    if (!inView || paused || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const next = setTimeout(() => setCurrent((k) => (k + 1) % n), STEP_MS);
    return () => clearTimeout(next);
  }, [inView, paused, current, n]);

  return (
    <figure
      ref={ref}
      className={styles.explainer}
      data-phone={first.phone ? "" : undefined}
      aria-label={label}
      style={{ "--ratio": `${first.w} / ${first.h}`, "--thread": c } as CSSProperties}
    >
      <Mat c={c}>
        <div className={styles.stage}>
          {steps.map((s, k) => (
            <div key={k} className={styles.layer} data-current={k === current ? "" : undefined}>
              <div className={styles.layerPic} style={{ "--ratio": `${s.w} / ${s.h}` } as CSSProperties}>
                {/* Decoded up front, or a step can appear before its picture does. */}
                <Enlarge shot={s} decoding="sync" onOpen={pause} onFocus={pause}>
                  {s.ring && (
                    <span
                      className={styles.ring}
                      aria-hidden="true"
                      style={{ left: `${s.ring.x}%`, top: `${s.ring.y}%`, width: `${s.ring.w}%`, height: `${s.ring.h}%` }}
                    />
                  )}
                </Enlarge>
              </div>
              <p className={styles.layerCaption}>
                <span className={styles.stepNo}>{k + 1}.</span> {s.caption}
              </p>
            </div>
          ))}
        </div>
      </Mat>
      <ol className={styles.steps}>
        {steps.map((s, k) => (
          <li key={k}>
            <button
              type="button"
              className={styles.step}
              aria-current={k === current ? "step" : undefined}
              onClick={() => {
                setCurrent(k);
                pause();
              }}
            >
              <span className={styles.stepNo}>{k + 1}.</span> {s.caption}
            </button>
          </li>
        ))}
      </ol>
      <button type="button" className={`${styles.textButton} ${styles.pause}`} onClick={() => setPaused((p) => !p)}>
        {paused ? "Play the walkthrough" : "Pause the walkthrough"}
      </button>
    </figure>
  );
}
