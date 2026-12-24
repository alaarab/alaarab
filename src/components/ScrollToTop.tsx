import { useLayoutEffect } from "react";
import { useLocation, useNavigationType } from "react-router";

/**
 * Following a link starts the new page at its top, for the eyes and for the
 * keyboard: focus moves to the heading, which also announces the page. The
 * browser restores its own position on Back, Forward and reload, the editor
 * replaces its address mid-sentence, and in-page anchors scroll themselves.
 */
export function ScrollToTop() {
  const { pathname, hash } = useLocation();
  const type = useNavigationType();

  // Before paint, or the new page's foot shows for a frame.
  useLayoutEffect(() => {
    if (type !== "PUSH" || hash) return;
    window.scrollTo(0, 0);
    const start = document.querySelector<HTMLElement>("h1") ?? document.querySelector("main");
    if (!start) return;
    start.tabIndex = -1;
    start.focus({ preventScroll: true });
  }, [pathname, hash, type]);

  return null;
}
