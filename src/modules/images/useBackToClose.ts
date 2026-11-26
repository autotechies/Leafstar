"use client";

import { useEffect, useRef } from "react";

/*
  Makes the phone's back gesture (and the browser's Back button) close an overlay instead of leaving the page.
  Opening adds one history entry; Back removes it and closes the overlay; closing from the screen removes
  the entry again, so the history never fills up with leftovers.
*/
export function useBackToClose(open: boolean, onClose: () => void) {
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });

  useEffect(() => {
    if (!open) return;
    const marker = Math.random().toString(36).slice(2);
    let pushed = false;
    let closedByBack = false;

    const onPop = () => {
      if (!pushed) return;
      if ((window.history.state as { lsOverlay?: string } | null)?.lsOverlay !== marker) {
        closedByBack = true;
        closeRef.current();
      }
    };

    // Defer pushState so React StrictMode's immediate dev unmount never fires an orphaned history.back() + popstate.
    const timer = window.setTimeout(() => {
      window.history.pushState({ ...(window.history.state as Record<string, unknown> | null), lsOverlay: marker }, "");
      pushed = true;
      window.addEventListener("popstate", onPop);
    }, 0);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("popstate", onPop);
      // Closed from the screen (not by Back): take our entry off the history again.
      if (pushed && !closedByBack && (window.history.state as { lsOverlay?: string } | null)?.lsOverlay === marker) {
        window.history.back();
      }
    };
  }, [open]);
}
