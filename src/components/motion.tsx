"use client";

import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { formatCents } from "@/lib/money";

// The same values as the tokens in globals.css. Scripted animations can't read those.
const OUT = "cubic-bezier(0.23, 1, 0.32, 1)";
const IN_OUT = "cubic-bezier(0.77, 0, 0.175, 1)";
const SETTLE_MS = 220;
const STEP_MS = 60;
const MOVE_MS = 280;
const COUNT_MS = 400;

const lessMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The amount on screen part of the way through a count. Whole $100 steps, and always exact at the end. */
export function countStep(from: number, to: number, progress: number): number {
  if (progress >= 1) return to;
  const eased = 1 - (1 - Math.max(0, progress)) ** 3;
  return Math.round((from + (to - from) * eased) / 10_000) * 10_000;
}

/**
 * Money that counts to its new value when `moment` changes, and jumps there when only the amount does.
 * So the total rolls when a creator is swapped, but keeps up with the slider. `from` is where the first count starts.
 */
export function Count({ cents, moment, from }: { cents: number; moment: string; from?: number }) {
  const el = useRef<HTMLSpanElement>(null);
  const shown = useRef(from ?? cents);
  const settled = useRef<string | null>(null);

  useLayoutEffect(() => {
    const node = el.current!;
    const start = shown.current;
    const show = (value: number) => {
      shown.current = value;
      node.textContent = formatCents(value);
    };
    if (settled.current === moment || start === cents || lessMotion()) {
      settled.current = moment;
      show(cents);
      return;
    }
    show(start);
    let frame = 0;
    let began: number | null = null;
    const tick = (now: number) => {
      began ??= now;
      const progress = (now - began) / COUNT_MS;
      show(countStep(start, cents, progress));
      if (progress < 1) frame = requestAnimationFrame(tick);
      else settled.current = moment;
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [cents, moment]);

  return <span ref={el}>{formatCents(cents)}</span>;
}

/**
 * Newcomers on the board settle in one by one. When the cast changes, the cards that stay slide to their new places.
 * Children need a `data-key`. Runs on transforms, so a slider being dragged is never blocked.
 */
export function useSettle(list: RefObject<HTMLElement | null>) {
  const places = useRef(new Map<string, { x: number; y: number }>());
  useLayoutEffect(() => {
    if (!list.current) return;
    const before = places.current;
    const now = new Map<string, { x: number; y: number }>();
    const cards = [...list.current.querySelectorAll<HTMLElement>(":scope > [data-key]")];
    for (const card of cards) now.set(card.dataset.key!, { x: card.offsetLeft, y: card.offsetTop });
    places.current = now;

    const fresh = cards.filter((c) => !before.has(c.dataset.key!));
    const calm = lessMotion();
    fresh.forEach((card, i) =>
      card.animate(
        [{ opacity: 0, transform: calm ? "none" : "translateY(8px)" }, { opacity: 1, transform: "none" }],
        { duration: SETTLE_MS, delay: calm ? 0 : i * STEP_MS, easing: OUT, fill: "backwards" },
      ),
    );
    const swapped = fresh.length > 0 || before.size !== now.size;
    if (!swapped || calm) return;
    for (const card of cards) {
      const was = before.get(card.dataset.key!);
      const is = now.get(card.dataset.key!)!;
      if (!was || (was.x === is.x && was.y === is.y)) continue;
      card.animate([{ transform: `translate(${was.x - is.x}px, ${was.y - is.y}px)` }, { transform: "none" }], { duration: MOVE_MS, easing: IN_OUT });
    }
  });
}

/** Fills from zero the first time it is seen. The number beside it says the same. */
export function Meter({ percent }: { percent: number }) {
  const el = useRef<HTMLSpanElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const watcher = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      setSeen(true);
      watcher.disconnect();
    });
    watcher.observe(el.current!);
    return () => watcher.disconnect();
  }, []);
  return <span className="meter" aria-hidden="true" ref={el}><i style={{ transform: `scaleX(${seen ? percent / 100 : 0})` }} /></span>;
}

/** The booking stamp: a check mark that draws itself once. */
export function Check() {
  return <svg className="check-mark" viewBox="0 0 24 24" aria-hidden="true"><path d="m4 13 5 5L20 6" pathLength={1} /></svg>;
}
