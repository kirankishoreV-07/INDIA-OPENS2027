"use client";
import { useEffect, useRef, useState } from "react";

const svg = (size: number) => ({ width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true });

export const Lamp = ({ size = 22 }: { size?: number }) => (
  <svg {...svg(size)}><path d="M4 12h13c0 3-2.6 5-6.500 5S4 15 4 12Z" /><path d="M17 12c2-.2 3.500-1.200 4.500-3" /><path d="M4 12c-1.500-.5-2-2.500-.5-3s2 .8 1.500 1.8" /><path d="M8 20h5M10.500 17v3" /><path d="M10.500 12V9.500M10.500 6.500c1.500-1 .2-2 1.200-3.500" /></svg>
);
export const Icon = ({ name, size = 20 }: { name: "mic" | "sound" | "send" | "check" | "cross" | "cart"; size?: number }) => (
  <svg {...svg(size)}>
    {name === "mic" && <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.500 11a6.500 6.500 0 0 0 13 0M12 17.500V21" /></>}
    {name === "sound" && <><path d="M4 9.500v5h3.500L12 19V5L7.500 9.500H4Z" /><path d="M15.500 9a4 4 0 0 1 0 6M18 6.500a7.500 7.500 0 0 1 0 11" /></>}
    {name === "send" && <path d="M5 12h13M13 6l6 6-6 6" />}
    {name === "check" && <path d="m5 12.500 4.500 4.500L19 7.500" />}
    {name === "cross" && <path d="M6 6l12 12M18 6 6 18" />}
    {name === "cart" && <><path d="M4 8h16l-1.500 9a3 3 0 0 1-3 2.500h-7a3 3 0 0 1-3-2.500L4 8Z" /><path d="M8.500 8a3.500 3.500 0 0 1 7 0" /></>}
  </svg>
);

/* Original line drawings, chosen from the dish name. */
const KINDS: [RegExp, string, string][] = [
  [/dosa|chaat|puri|dabeli|roll|pav|paratha|bhature/i, "#ffd27a", "M3 17C4 8 12 4 21 6c-1 9-9 14-18 11ZM7 14.500c4-.5 7-3 9-6M6 17.500c5 0 10-3 12.500-8"],
  [/rasmalai|gulab|custard|brownie|chikki|dessert|sweet/i, "#ffc2cf", "M5 12h14l-1.500 7h-11L5 12ZM6 12c0-3 2.500-5 6-5s6 2 6 5M12 7V4"],
  [/prawn|fish|crab|seafood/i, "#a8dcff", "M3 12c3-5 10-6 14 0-4 6-11 5-14 0ZM17 12l4-3.500v7L17 12ZM7.500 11h.01"],
  [/noodle|manchurian|schezwan|kung|chinese/i, "#ffb59e", "M4 11h16c0 5-3.500 8-8 8s-8-3-8-8ZM8 11V6M12 11V5M16 11V6M5 4l15 3"],
  [/salad|sprout|quinoa|healthy/i, "#c2e9a0", "M19 5c-9 0-13 4-13 9 0 2.500 2 4.500 4.500 4.500C16 18.500 19 13 19 5ZM5 21c2-5 5-8 9-10"],
  [/biryani|rice|khichdi|thali|chicken|mutton|rogan/i, "#ffc46b", "M3.500 12h17c-.3 4.500-4 7.500-8.500 7.500S3.800 16.500 3.500 12ZM6 12c.5-3.500 3-5.500 6-5.500s5.500 2 6 5.500M10 4c-1 1 1 1.500 0 2.500"],
];

const PLAIN: [RegExp, string, string] = [/./, "#ffd9a8", "M5 10h14v5a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4v-5ZM3 10h18M9 6c-1 1 1 1.500 0 2.500M14 5c-1 1 1 2 0 3.500"];

export function artFor(name: string) {
  const [, tint, path] = KINDS.find(([re]) => re.test(name)) ?? PLAIN;
  return { tint, path };
}

export function DishArt({ name, size = 44 }: { name: string; size?: number }) {
  const { tint, path } = artFor(name);
  return (
    <span className="art" style={{ width: size, height: size, background: tint }}>
      <svg {...svg(size * 0.64)}><path d={path} /></svg>
    </span>
  );
}

export const Orb = ({ size = 40, busy = false }: { size?: number; busy?: boolean }) => (
  <span className={busy ? "orb busy" : "orb"} style={{ width: size, height: size }}><Lamp size={size * 0.56} /></span>
);

/** Counts smoothly from the previous value to the new one. */
export function Money({ value, prefix = "₹" }: { value: number; prefix?: string }) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current;
    const began = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - began) / 550);
      const next = Math.round(start + (value - start) * (1 - (1 - t) ** 3));
      from.current = next;
      setShown(next);
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    // A hidden tab pauses animation frames, so make sure the final number always lands.
    const settle = setTimeout(() => { from.current = value; setShown(value); }, 700);
    return () => { cancelAnimationFrame(frame); clearTimeout(settle); };
  }, [value]);
  return <span className="num">{prefix}{shown}</span>;
}

const STAGES = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];
const NAMES = ["Placed", "Accepted", "Cooking", "On the way", "Delivered"];

export function Tracker({ status }: { status: string }) {
  const at = Math.max(0, STAGES.indexOf(status));
  const done = status === "CANCELLED" ? 0 : at / (STAGES.length - 1);
  return (
    <div>
      <div className={`track${status === "DELIVERED" || status === "CANCELLED" ? " still" : ""}`}>
        <div className="road"><i style={{ transform: `scaleX(${done})` }} /></div>
        <div className="rider" style={{ transform: `translateX(${done * 100}%)` }}>
          <svg {...svg(40)} strokeWidth={1.5}><circle cx="6" cy="17" r="2.500" /><circle cx="18" cy="17" r="2.500" /><path d="M8.500 17h7l1.500-7h2.500M14 10h3M6 14.500h5l1-4.500H7.500v4.500" /></svg>
        </div>
      </div>
      <div className="stages">{NAMES.map((n, i) => <span key={n} className={status !== "CANCELLED" && i <= at ? "on" : ""}>{n}</span>)}</div>
    </div>
  );
}
