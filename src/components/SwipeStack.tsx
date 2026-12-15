import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useLocation, useNavigate, useNavigationType } from "react-router-dom";

export const TABS = ["/", "/summary", "/people", "/settings"];

const EDGE = 28; // px from the screen edge where a swipe can start
const DURATION = 320; // ms for the settle animation
const EASE = "cubic-bezier(0.2, 0.85, 0.25, 1)"; // close to UIKit's navigation curve
const PARALLAX = 0.3; // the page underneath moves at 30% speed, like iOS

type Kind = "back" | "prevTab" | "nextTab";
interface Gesture {
  kind: Kind;
  target: string;
  go: () => void;
}

function isIOSBrowserTab() {
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  // Safari tabs already have their own edge swipes for back and forward, so only add ours in the installed app.
  return ios && !standalone;
}

/**
 * Renders the current screen and, during an edge swipe, the screen it leads to.
 * Back swipes work like iOS: the page follows your finger and the previous page slides in
 * underneath with parallax and a fading shadow. Tab swipes slide both pages side by side.
 * The finger drives transforms directly through refs, so React doesn't re-render while dragging.
 */
export default function SwipeStack({ renderRoute }: { renderRoute: (path?: string) => ReactNode }) {
  const nav = useNavigate();
  const loc = useLocation();
  const navType = useNavigationType();
  const [gesture, setGesture] = useState<Gesture | null>(null);

  const frontRef = useRef<HTMLDivElement>(null);
  const underRef = useRef<HTMLDivElement>(null);
  const dimRef = useRef<HTMLDivElement>(null);

  // Our own copy of the back stack, so the page underneath matches what "back" will show.
  const stack = useRef<string[]>([loc.pathname]);
  const lastKey = useRef(loc.key);
  useEffect(() => {
    if (loc.key === lastKey.current) return;
    lastKey.current = loc.key;
    const s = stack.current;
    if (navType === "PUSH") s.push(loc.pathname);
    else if (navType === "REPLACE") s[s.length - 1] = loc.pathname;
    else if (s.length >= 2 && s[s.length - 2] === loc.pathname) s.pop();
    else stack.current = [loc.pathname];
  }, [loc, navType]);

  const lastSwipe = useRef(0);
  const live = useRef<{ g: Gesture | null; side: "left" | "right" | null; x0: number; y0: number; locked: boolean; dx: number; t: number; v: number } | null>(null);
  const settling = useRef(false);
  const pathRef = useRef(loc.pathname);
  pathRef.current = loc.pathname;

  function targetFor(side: "left" | "right"): Gesture | null {
    const p = pathRef.current;
    const tab = TABS.indexOf(p);
    if (tab !== -1) {
      const next = side === "left" ? tab - 1 : tab + 1;
      if (next < 0 || next >= TABS.length) return null;
      return { kind: side === "left" ? "prevTab" : "nextTab", target: TABS[next], go: () => nav(TABS[next], { replace: true }) };
    }
    if (side === "right") return null;
    const s = stack.current;
    if (s.length >= 2) return { kind: "back", target: s[s.length - 2], go: () => nav(-1) };
    return { kind: "back", target: "/", go: () => nav("/", { replace: true }) };
  }

  /** Position both layers for a finger offset dx (positive = moving right). */
  function paint(kind: Kind, dx: number, animate: boolean) {
    const W = window.innerWidth;
    const f = frontRef.current;
    const u = underRef.current;
    const tr = animate ? `transform ${DURATION}ms ${EASE}, opacity ${DURATION}ms ${EASE}` : "none";
    if (f) {
      f.style.transition = tr;
      f.style.transform = `translate3d(${dx}px,0,0)`;
    }
    if (u) {
      u.style.transition = tr;
      const ux = kind === "back" ? (dx - W) * PARALLAX : kind === "prevTab" ? dx - W : W + dx;
      u.style.transform = `translate3d(${ux}px,0,0)`;
    }
    const progress = Math.min(1, Math.abs(dx) / W);
    if (dimRef.current) {
      dimRef.current.style.transition = tr;
      dimRef.current.style.opacity = kind === "back" ? String(0.12 * (1 - progress)) : "0";
    }
    if (f) f.style.boxShadow = kind === "back" ? `-6px 0 24px rgba(0,0,0,${(0.18 * (1 - progress)).toFixed(3)})` : "";
  }

  // Once the underlay is mounted for a new gesture, put everything at its starting position.
  useLayoutEffect(() => {
    if (gesture && live.current) paint(gesture.kind, live.current.dx, false);
  }, [gesture]);

  useEffect(() => {
    if (isIOSBrowserTab()) return;

    const onStart = (e: TouchEvent) => {
      if (settling.current || e.touches.length !== 1) return;
      const t = e.touches[0];
      const el = e.target as Element;
      // Anywhere on the tab bar: direction is decided once the finger starts moving.
      if (el?.closest?.("[data-tabbar]") && TABS.includes(pathRef.current)) {
        live.current = { g: null, side: null, x0: t.clientX, y0: t.clientY, locked: false, dx: 0, t: e.timeStamp, v: 0 };
        return;
      }
      const side = t.clientX <= EDGE ? "left" : t.clientX >= window.innerWidth - EDGE ? "right" : null;
      if (!side || el?.closest?.("[data-no-swipe], input, textarea, select")) return;
      const g = targetFor(side);
      if (!g) return;
      live.current = { g, side, x0: t.clientX, y0: t.clientY, locked: false, dx: 0, t: e.timeStamp, v: 0 };
    };

    const onMove = (e: TouchEvent) => {
      const s = live.current;
      if (!s) return;
      const t = e.touches[0];
      const rawDx = t.clientX - s.x0;
      const dy = t.clientY - s.y0;
      if (!s.locked) {
        if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(rawDx)) {
          live.current = null; // it's a vertical scroll
          return;
        }
        if (Math.abs(rawDx) < 8) return;
        if (!s.side) {
          // Tab bar swipe: dragging right shows the previous tab, dragging left the next.
          s.side = rawDx > 0 ? "left" : "right";
          s.g = targetFor(s.side);
          if (!s.g) {
            live.current = null;
            return;
          }
        }
        s.locked = true;
        setGesture(s.g); // mounts the page underneath
      }
      if (!s.g || !s.side) return;
      if (e.cancelable) e.preventDefault();
      // Only allow movement in the swipe's direction, with a little resistance past the start.
      const dir = s.side === "left" ? 1 : -1;
      const along = rawDx * dir;
      const dx = (along >= 0 ? along : along / 4) * dir;
      const dt = Math.max(1, e.timeStamp - s.t);
      s.v = 0.7 * ((dx - s.dx) / dt) + 0.3 * s.v; // smoothed px/ms
      s.dx = dx;
      s.t = e.timeStamp;
      paint(s.g.kind, dx, false);
    };

    // A swipe that starts on a tab shouldn't also tap it.
    const onClick = (e: MouseEvent) => {
      if (Date.now() - lastSwipe.current < 500) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    const onEnd = () => {
      const s = live.current;
      live.current = null;
      if (!s?.locked || !s.g || !s.side) return;
      lastSwipe.current = Date.now();
      const g = s.g;
      const W = window.innerWidth;
      const dir = s.side === "left" ? 1 : -1;
      const travel = s.dx * dir;
      const vel = s.v * dir;
      const commit = (travel > W * 0.4 && vel > -0.3) || (vel > 0.45 && travel > 24);
      settling.current = true;
      paint(g.kind, commit ? W * dir : 0, true);
      window.setTimeout(() => {
        settling.current = false;
        if (commit) {
          navigator.vibrate?.(8);
          g.go();
        } else {
          const f = frontRef.current;
          if (f) {
            f.style.transition = "none";
            f.style.transform = "";
            f.style.boxShadow = "";
          }
        }
        setGesture(null);
      }, DURATION + 20);
    };

    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: false });
    window.addEventListener("touchend", onEnd);
    window.addEventListener("touchcancel", onEnd);
    window.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("click", onClick, true);
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
      window.removeEventListener("touchcancel", onEnd);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const backKind = gesture?.kind === "back";

  return (
    <div className="fixed inset-0 overflow-hidden bg-stone-50 dark:bg-stone-950">
      {gesture && (
        <div ref={underRef} className="screen-frame" style={{ zIndex: backKind ? 0 : 1 }} aria-hidden data-testid="swipe-under">
          <div className="screen-scroll">{renderRoute(gesture.target)}</div>
          <div ref={dimRef} className="pointer-events-none absolute inset-0 bg-black" style={{ opacity: 0 }} />
        </div>
      )}
      <div key={loc.pathname} ref={frontRef} className="screen-frame" style={{ zIndex: backKind ? 1 : 0 }} data-testid="swipe-front">
        <div className="screen-scroll">{renderRoute()}</div>
      </div>
    </div>
  );
}
