"use client";
import { useRef, useState } from "react";

const HOLD_MS = 900;

/** Hold to agree, so a stray tap cannot order food. Keyboards and screen readers press it normally. */
export function HoldButton({ children, disabled, onDone }: { children: React.ReactNode; disabled?: boolean; onDone: () => void }) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [state, setState] = useState<"idle" | "holding" | "short">("idle");

  const stop = () => {
    clearTimeout(timer.current);
    setState((s) => (s === "holding" ? "short" : s));
  };
  return (
    <button
      type="button" className={`primary hold ${state}`} disabled={disabled} style={{ "--hold": `${HOLD_MS}ms` } as React.CSSProperties}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        clearTimeout(timer.current);
        setState("holding");
        timer.current = setTimeout(() => { setState("idle"); navigator.vibrate?.(30); onDone(); }, HOLD_MS);
      }}
      onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop} onContextMenu={(e) => e.preventDefault()}
      // detail is 0 when the click came from a keyboard or assistive technology.
      onClick={(e) => { if (e.detail === 0) onDone(); }}
    >
      <span>{state === "short" ? "Keep holding to order" : children}</span>
    </button>
  );
}
