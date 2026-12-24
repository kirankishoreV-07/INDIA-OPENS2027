"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { artFor, DishArt } from "./Art";
import { label } from "./api";

export interface PlateDish { id: string; name: string; price: number; spice: number; eta: number; rating: number; restaurant: string; allergens: string[] }
export interface Plate {
  city: string; bowls: string; counts: Record<string, number>; heard: string[]; avoiding: string[]; diet: string;
  limits: { price: number | null; minutes: number | null }; unclear: boolean; relax: { bowl: string; gives: number } | null; dishes: PlateDish[];
}

const BOWLS = ["Allergy", "Diet", "Closed", "Budget", "Time", "Craving"];
const PROGRESS: Record<string, number> = { PLACED: 0.06, ACCEPTED: 0.25, PREPARING: 0.5, OUT_FOR_DELIVERY: 0.78, DELIVERED: 1, CANCELLED: 0 };
const GOLDEN = Math.PI * (3 - Math.sqrt(5));
// Shares of the plate's radius.
const WELL = 0.5, RING = 0.77, BOWL = 0.18, HOLE = 0.23;

/** Why a dish is in its bowl, in words a person would use. */
function reason(d: PlateDish, bowl: number, p: Plate) {
  if (bowl === 1) return `Contains ${d.allergens.filter((a) => p.avoiding.includes(a)).map(label).join(", ")}`;
  if (bowl === 2) return `Not suitable for a ${p.diet} diet`;
  if (bowl === 3) return `${d.restaurant} is closed`;
  if (bowl === 4) return `₹${d.price}, over ₹${p.limits.price}`;
  if (bowl === 5) return `${d.eta} min, over ${p.limits.minutes}`;
  if (bowl === 6) return "Not what you asked for";
  return `★ ${d.rating} · ${d.eta} min · ${d.restaurant}`;
}

interface Grain { x: number; y: number; r: number; a: number; from: number[]; to: number[]; start: number; path: Path2D; tint: string }

export function Thali({ plate, picks, order, stale, onAdd }: {
  plate: Plate | null; picks: string[]; order: { status: string; items: { dish_id: string; name: string }[] } | null; stale: boolean; onAdd: (d: PlateDish) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const grains = useRef<Grain[]>([]);
  const frame = useRef(0);
  const filled = useRef(0);
  const [size, setSize] = useState(0);
  const [scheme, setScheme] = useState(0);
  const [tip, setTip] = useState<{ i: number; x: number; y: number } | null>(null);
  const [open, setOpen] = useState(0);
  const chosen = order ? order.items.map((i) => i.dish_id) : picks;
  const chosenKey = chosen.join();
  const status = order?.status ?? "";

  /** Dishes still on the plate, best rated first so they sit nearest the middle. */
  const kept = useMemo(() => {
    if (!plate) return [];
    return plate.dishes.map((_, i) => i).filter((i) => plate.bowls[i] === "0").sort((a, b) => plate.dishes[b].rating - plate.dishes[a].rating);
  }, [plate]);

  useEffect(() => {
    const watch = new ResizeObserver(([e]) => setSize(Math.round(e.contentRect.width)));
    watch.observe(box.current!);
    const dark = matchMedia("(prefers-color-scheme: dark)");
    const repaint = () => setScheme((n) => n + 1);
    dark.addEventListener("change", repaint);
    return () => { watch.disconnect(); dark.removeEventListener("change", repaint); };
  }, []);

  useEffect(() => {
    if (!plate || !size) return;
    const R = size / 2;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (grains.current.length !== plate.dishes.length) {
      // First serving: everything pours from the middle.
      grains.current = plate.dishes.map((d) => {
        const { tint, path } = artFor(d.name);
        return { x: R, y: R, r: 0, a: 0, from: [], to: [], start: 0, path: new Path2D(path), tint };
      });
    }
    const targets: number[][] = [];
    const spiral = (cx: number, cy: number, radius: number, hole: number, list: number[], biggest: number, alpha: number) => {
      const step = Math.sqrt((radius ** 2 - hole ** 2) / Math.max(1, list.length));
      const r = Math.min(biggest, step * (hole ? 0.6 : 0.78));
      list.forEach((i, n) => {
        const d = Math.sqrt(hole ** 2 + (Math.max(0, radius - r) ** 2 - hole ** 2) * ((n + 0.5) / list.length));
        targets[i] = [cx + d * Math.cos(n * GOLDEN), cy + d * Math.sin(n * GOLDEN), r, alpha];
      });
    };
    const chosenIndex = [...new Set(chosen)].map((id) => plate.dishes.findIndex((d) => d.id === id)).filter((i) => i >= 0).slice(0, 4);
    const rest = (list: number[]) => list.filter((i) => !chosenIndex.includes(i));
    if (order) {
      const beads = rest(plate.dishes.map((_, i) => i));
      beads.forEach((i, n) => {
        const angle = (n / beads.length) * 2 * Math.PI - Math.PI / 2;
        const d = R * (0.82 + 0.05 * (n % 3));
        targets[i] = [R + d * Math.cos(angle), R + d * Math.sin(angle), R * 0.017, 1];
      });
    } else {
      spiral(R, R, R * WELL, chosenIndex.length ? R * (HOLE + 0.04) : 0, rest(kept), R * 0.1, plate.unclear ? 0.15 : 1);
      BOWLS.forEach((_, b) => {
        const angle = (b / 6) * 2 * Math.PI - Math.PI / 2;
        const list = rest(plate.dishes.map((_, i) => i).filter((i) => plate.bowls[i] === String(b + 1)));
        spiral(R + R * RING * Math.cos(angle), R + R * RING * Math.sin(angle), R * BOWL * 0.86, 0, list, R * 0.028, 0.75);
      });
    }
    chosenIndex.forEach((i, n) => {
      const many = chosenIndex.length > 1;
      const angle = (n / chosenIndex.length) * 2 * Math.PI - Math.PI / 2;
      targets[i] = [R + (many ? R * 0.12 * Math.cos(angle) : 0), R + (many ? R * 0.12 * Math.sin(angle) : 0), R * (many ? 0.11 : 0.2), 1];
    });

    const now = performance.now();
    grains.current.forEach((g, i) => {
      if (g.to.length && g.to.every((v, k) => Math.abs(v - targets[i][k]) < 0.01)) return;
      g.from = [g.x, g.y, g.r, g.a];
      g.to = targets[i];
      g.start = now + (still ? -1e6 : ((i * 37) % 100) * 3);
    });

    const css = getComputedStyle(box.current!);
    const bead = { on: css.getPropertyValue("--accent"), off: css.getPropertyValue("--bead"), ink: "#2c2415" };
    const goal = order ? PROGRESS[status] ?? 0 : 0;
    const ctx = canvas.current!.getContext("2d")!;
    const dpr = Math.min(2, devicePixelRatio || 1);
    canvas.current!.width = canvas.current!.height = size * dpr;
    const onTop = new Set(chosenIndex);

    const paint = (g: Grain, colour: string) => {
      if (g.r < 0.2 || g.a <= 0) return;
      ctx.globalAlpha = g.a;
      ctx.fillStyle = colour;
      ctx.beginPath();
      ctx.arc(g.x, g.y, g.r, 0, 7);
      ctx.fill();
      if (g.r > 9) {
        const k = (g.r * 1.25) / 24;
        ctx.save();
        ctx.translate(g.x - 12 * k, g.y - 12 * k);
        ctx.scale(k, k);
        ctx.strokeStyle = bead.ink;
        ctx.lineWidth = 1.8;
        ctx.lineCap = ctx.lineJoin = "round";
        ctx.stroke(g.path);
        ctx.restore();
      }
    };
    const draw = (time: number) => {
      let moving = false;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);
      filled.current = still ? goal : filled.current + (goal - filled.current) * 0.05;
      if (Math.abs(goal - filled.current) > 0.002) moving = true;
      else filled.current = goal;
      grains.current.forEach((g, i) => {
        const t = Math.min(1, Math.max(0, (time - g.start) / 700));
        if (t < 1) moving = true;
        const e = 1 - (1 - t) ** 3;
        const [x, y, r, a] = g.from.map((v, k) => v + (g.to[k] - v) * e);
        // A slight curve, as if swept round the plate.
        const bend = Math.sin(Math.PI * e) * 0.16;
        g.x = x - (g.to[1] - g.from[1]) * bend;
        g.y = y + (g.to[0] - g.from[0]) * bend;
        g.r = r;
        g.a = a;
        if (!onTop.has(i)) paint(g, order ? (filled.current > 0 && i / grains.current.length <= filled.current ? bead.on : bead.off) : g.tint);
      });
      onTop.forEach((i) => paint(grains.current[i], grains.current[i].tint));
      frame.current = moving ? requestAnimationFrame(draw) : 0;
    };
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(draw);
    setTip(null);
    return () => cancelAnimationFrame(frame.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plate, size, scheme, chosenKey, status, kept]);

  function point(e: React.PointerEvent) {
    if (!plate || order || plate.unclear) return;
    const b = canvas.current!.getBoundingClientRect();
    const x = e.clientX - b.left, y = e.clientY - b.top;
    let best = -1, near = 1e9;
    grains.current.forEach((g, i) => {
      const d = Math.hypot(g.x - x, g.y - y) - g.r;
      if (d < near) { near = d; best = i; }
    });
    setTip(near < 7 && plate.bowls[best] === "0" ? { i: best, x: grains.current[best].x, y: grains.current[best].y } : null);
  }

  const show = (bowl: number) => { setOpen(bowl); dialog.current?.showModal(); };
  const listed = !plate ? [] : open === 0 ? kept : plate.dishes.map((_, i) => i).filter((i) => plate.bowls[i] === String(open));
  const tipDish = tip && plate ? plate.dishes[tip.i] : null;

  return (
    <div className={`thali${order ? " serving" : ""}${stale || plate?.unclear ? " dim" : ""}`} ref={box} onPointerLeave={() => setTip(null)}>
      <div className="steel" />
      {BOWLS.map((name, b) => {
        const angle = (b / 6) * 2 * Math.PI - Math.PI / 2;
        return <i key={name} className="bowl" style={{ left: `${50 + 50 * RING * Math.cos(angle)}%`, top: `${50 + 50 * RING * Math.sin(angle)}%`, animationDelay: `${0.25 + b * 0.07}s` }} />;
      })}
      <canvas ref={canvas} aria-hidden onPointerMove={point} onPointerDown={point} />
      {!order && plate && BOWLS.map((name, b) => {
        const angle = (b / 6) * 2 * Math.PI - Math.PI / 2;
        const n = plate.counts[name.toLowerCase()];
        return (
          <button key={name} className="bowl-label" disabled={!n} onClick={() => show(b + 1)} aria-label={`${n} dishes ruled out by ${name.toLowerCase()}. See why.`}
            style={{ left: `${50 + 50 * RING * Math.cos(angle)}%`, top: `${50 + 50 * RING * Math.sin(angle)}%` }}>
            <span>{name}<b key={n} className="num">{n}</b></span>
          </button>
        );
      })}
      {status === "PREPARING" && <div className="steam" aria-hidden><i /><i /><i /></div>}
      {tip && tipDish && (
        <div className="tip" style={{ left: `clamp(110px, ${tip.x}px, calc(100% - 110px))`, top: tip.y }}>
          <b>{tipDish.name}</b> ₹{tipDish.price}
          <div className="muted">{reason(tipDish, 0, plate!)}</div>
          <button className="small primary" onClick={() => { onAdd(tipDish); setTip(null); }}>Add</button>
        </div>
      )}
      {!order && !!kept.length && !plate?.unclear && <button className="small browse" onClick={() => show(0)}>List all {kept.length}</button>}
      <dialog ref={dialog} aria-labelledby="bowl-title" onClick={(e) => { if (e.target === dialog.current) dialog.current.close(); }}>
        <div className="spread">
          <h2 id="bowl-title">{open === 0 ? "On your plate" : `Set aside: ${BOWLS[open - 1].toLowerCase()}`}</h2>
          <button className="small" onClick={() => dialog.current?.close()}>Close</button>
        </div>
        <ul>
          {listed.slice(0, 60).map((i) => {
            const d = plate!.dishes[i];
            return (
              <li key={d.id}>
                <DishArt name={d.name} size={38} />
                <div>{d.name} <span className="num muted">₹{d.price}</span><div className="muted">{reason(d, open, plate!)}</div></div>
                {open === 0 && <button className="small" onClick={() => { dialog.current?.close(); onAdd(d); }} aria-label={`Add ${d.name} from ${d.restaurant}`}>Add</button>}
              </li>
            );
          })}
        </ul>
        {listed.length > 60 && <p className="muted">And {listed.length - 60} more. Ask for something specific to narrow it.</p>}
      </dialog>
    </div>
  );
}
