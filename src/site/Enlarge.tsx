import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from "react";
import type { Shot } from "./visuals";
import styles from "./embroidery.module.css";

/** The screenshot by itself at full size. Wider than the window, it pans. */
function FullSize({ shot, onClose }: { shot: Shot; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);
  return (
    <dialog ref={ref} className={styles.fullSize} aria-label={shot.caption} onClose={onClose}>
      <div className={styles.fullBar}>
        <p>{shot.caption}</p>
        <button type="button" className={styles.textButton} onClick={() => ref.current?.close()}>
          Close
        </button>
      </div>
      <div className={styles.fullPane} role="group" aria-label="Full-size screenshot" tabIndex={0}>
        <img src={shot.src} alt={shot.alt} width={shot.w} height={shot.h} data-phone={shot.phone ? "" : undefined} />
      </div>
    </dialog>
  );
}

/** A screenshot that opens at full size. Children are drawn over the image. */
export function Enlarge({ shot, eager = false, decoding = "async", onOpen, onFocus, children }: {
  shot: Shot;
  eager?: boolean;
  decoding?: "async" | "sync";
  onOpen?: () => void;
  onFocus?: () => void;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className={styles.enlarge}
        style={{ "--w": shot.w, "--h": shot.h } as CSSProperties}
        onFocus={onFocus}
        onClick={() => {
          onOpen?.();
          setOpen(true);
        }}
      >
        <img
          src={shot.src}
          alt={shot.alt}
          width={shot.w}
          height={shot.h}
          loading={eager ? "eager" : "lazy"}
          fetchPriority={eager ? "high" : undefined}
          decoding={decoding}
          className={styles.shot}
        />
        {children}
        <span className={styles.srOnly}>Enlarge</span>
      </button>
      {open && <FullSize shot={shot} onClose={() => setOpen(false)} />}
    </>
  );
}
