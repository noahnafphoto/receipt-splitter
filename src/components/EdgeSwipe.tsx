import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

export const TABS = ["/", "/summary", "/people", "/settings"];
const TAB_LABELS: Record<string, string> = { "/": "Receipts", "/summary": "Summary", "/people": "People", "/settings": "Settings" };

const EDGE = 28; // px from the screen edge where a swipe can start
const TRIGGER = 80; // px of travel needed to act

function isIOSBrowserTab() {
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  // Safari tabs already have their own edge swipe for back and forward, so only add ours in the installed app.
  return ios && !standalone;
}

/**
 * Swipe in from the left edge to go back (or to the previous tab).
 * Swipe in from the right edge to go to the next tab.
 */
export default function EdgeSwipe() {
  const nav = useNavigate();
  const loc = useLocation();
  const [drag, setDrag] = useState<{ side: "left" | "right"; progress: number; label: string } | null>(null);
  const state = useRef<{ side: "left" | "right"; x0: number; y0: number; locked: boolean; dx: number } | null>(null);
  const path = useRef(loc.pathname);
  path.current = loc.pathname;

  useEffect(() => {
    if (isIOSBrowserTab()) return;

    const target = (side: "left" | "right"): { label: string; go: () => void } | null => {
      const p = path.current;
      const tab = TABS.indexOf(p);
      if (tab !== -1) {
        const next = side === "left" ? tab - 1 : tab + 1;
        if (next < 0 || next >= TABS.length) return null;
        return { label: TAB_LABELS[TABS[next]], go: () => nav(TABS[next], { replace: true }) };
      }
      if (side === "right") return null;
      const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
      return { label: "Back", go: () => (idx > 0 ? nav(-1) : nav("/", { replace: true })) };
    };

    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      const t = e.touches[0];
      const side = t.clientX <= EDGE ? "left" : t.clientX >= window.innerWidth - EDGE ? "right" : null;
      if (!side || (e.target as Element)?.closest?.("[data-no-swipe], input, textarea, select")) return;
      if (!target(side)) return;
      state.current = { side, x0: t.clientX, y0: t.clientY, locked: false, dx: 0 };
    };

    const onMove = (e: TouchEvent) => {
      const s = state.current;
      if (!s) return;
      const t = e.touches[0];
      const dx = t.clientX - s.x0;
      const dy = t.clientY - s.y0;
      if (!s.locked) {
        if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) {
          state.current = null; // vertical scroll, not a swipe
          setDrag(null);
          return;
        }
        if (Math.abs(dx) > 10) s.locked = true;
      }
      if (!s.locked) return;
      if (e.cancelable) e.preventDefault();
      const travel = s.side === "left" ? dx : -dx;
      s.dx = travel;
      setDrag({ side: s.side, progress: Math.max(0, Math.min(1, travel / TRIGGER)), label: target(s.side)?.label ?? "" });
    };

    const onEnd = () => {
      const s = state.current;
      state.current = null;
      setDrag(null);
      if (s?.locked && s.dx >= TRIGGER) {
        navigator.vibrate?.(8);
        target(s.side)?.go();
      }
    };

    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: false });
    window.addEventListener("touchend", onEnd);
    window.addEventListener("touchcancel", onEnd);
    return () => {
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
      window.removeEventListener("touchcancel", onEnd);
    };
  }, [nav]);

  if (!drag) return null;
  const ready = drag.progress >= 1;
  const offset = -44 + drag.progress * 64;
  return (
    <div
      className="pointer-events-none fixed top-1/2 z-50 flex -translate-y-1/2 items-center gap-2"
      style={drag.side === "left" ? { left: offset } : { right: offset, flexDirection: "row-reverse" }}
      data-testid="edge-swipe"
    >
      <div
        className={`flex h-11 w-11 items-center justify-center rounded-full text-xl font-bold shadow-lg transition-colors ${
          ready ? "bg-brand text-white" : "bg-white text-stone-500 dark:bg-stone-800"
        }`}
        style={{ opacity: 0.4 + drag.progress * 0.6 }}
      >
        {drag.side === "left" ? "‹" : "›"}
      </div>
      {ready && <span className="rounded-full bg-stone-900/80 px-3 py-1 text-sm font-medium text-white">{drag.label}</span>}
    </div>
  );
}
