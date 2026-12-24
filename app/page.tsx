"use client";
import { useEffect, useRef, useState } from "react";
import { api, label } from "./components/api";
import { Confetti, DishArt, Icon, Money, Orb, Tracker } from "./components/Art";

type Item =
  | { kind: "user" | "assistant"; text: string }
  | { kind: "tool"; calls: { name: string; args: unknown; ok: boolean; summary: string; ms: number }[] }
  | { kind: "preview"; preview: any }
  | { kind: "meta"; text: string; live?: boolean }
  | { kind: "track"; order: any };

const HEADLINE = ["Say", "it.", "Genie", "plates", "it", "up."];
const DISHES = ["Paneer Biryani", "Mysore Masala Dosa", "Rasmalai", "Prawn Curry", "Veg Hakka Noodles", "Quinoa Salad", "Pav Bhaji", "Chocolate Brownie"];

export default function Genie() {
  const [items, setItems] = useState<Item[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [cart, setCart] = useState<any>(null);
  const [hello, setHello] = useState<{ line: string; chips: string[] } | null>(null);
  const [voice, setVoice] = useState(false);
  const [listening, setListening] = useState(false);
  const [share, setShare] = useState("");
  const [party, setParty] = useState(0);
  const end = useRef<HTMLDivElement>(null);
  const history = useRef<{ role: "user" | "assistant"; text: string }[]>([]);
  const sources = useRef<EventSource[]>([]);

  const loadCart = () => api("cart").then(setCart).catch(() => {});
  useEffect(() => {
    loadCart();
    api("suggestions").then(setHello).catch(() => {});
    // Friends may be adding from a group link, so keep the panel fresh.
    const timer = setInterval(loadCart, 6000);
    return () => { clearInterval(timer); sources.current.forEach((s) => s.close()); };
  }, []);
  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [items]);

  const add = (item: Item) => setItems((all) => [...all, item]);

  function speak(line: string) {
    if (!voice || !("speechSynthesis" in window)) return;
    const u = new SpeechSynthesisUtterance(line.replace(/₹/g, " rupees "));
    u.lang = "en-IN";
    speechSynthesis.speak(u);
  }

  /** Live order status, pushed into the chat and shown on a moving tracker. */
  function follow(order: any) {
    setParty((n) => n + 1);
    setTimeout(() => setParty(0), 3200);
    add({ kind: "track", order });
    const source = new EventSource(`/api/orders/${order.order_id}/stream`);
    sources.current.push(source);
    let last = order.status;
    source.onmessage = (e) => {
      const next = JSON.parse(e.data);
      setItems((all) => all.map((i) => (i.kind === "track" && i.order.order_id === next.order_id ? { kind: "track", order: next } : i)));
      if (next.status !== last) add({ kind: "meta", live: true, text: `${next.restaurant}: ${label(next.status.toLowerCase())}` });
      last = next.status;
      if (last === "DELIVERED" || last === "CANCELLED") source.close();
    };
  }

  async function send(message: string) {
    if (!message.trim() || busy) return;
    setBusy(true);
    setText("");
    add({ kind: "user", text: message });
    const replies: string[] = [];
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message, history: history.current.slice(-8) }),
      });
      if (res.status === 401) return location.assign("/login");
      if (!res.ok || !res.body) throw new Error((await res.json().catch(() => ({}))).message ?? "Genie is unavailable.");
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop()!;
        for (const line of lines.filter(Boolean)) {
          const e = JSON.parse(line);
          if (e.type === "tool") {
            setItems((all) => {
              const last = all.at(-1);
              return last?.kind === "tool"
                ? [...all.slice(0, -1), { kind: "tool", calls: [...last.calls, e] }]
                : [...all, { kind: "tool", calls: [e] }];
            });
            if (e.name === "add_to_cart") loadCart();
          } else if (e.type === "text") {
            replies.push(e.text);
            add({ kind: "assistant", text: e.text });
            speak(e.text);
          } else if (e.type === "preview") add({ kind: "preview", preview: e.preview });
          else if (e.type === "order") follow(e.order);
          else if (e.type === "done") {
            const who = e.engine === "model" ? "AI model" : e.engine === "rules" ? "built-in planner" : "safety code";
            add({ kind: "meta", text: `${who} · ${e.toolCalls} tool calls · ${(e.ms / 1000).toFixed(1)}s${e.note ? ` · ${e.note}` : ""}` });
          }
        }
      }
      history.current.push({ role: "user", text: message }, { role: "assistant", text: replies.join("\n") });
    } catch (err) {
      add({ kind: "assistant", text: (err as Error).message });
    } finally {
      setBusy(false);
      loadCart();
    }
  }

  function listen() {
    const Recognition = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;
    if (!Recognition) return add({ kind: "meta", text: "Voice input needs Chrome, Edge or Safari." });
    const r = new Recognition();
    r.lang = "en-IN";
    setListening(true);
    setVoice(true);
    r.onresult = (e: any) => send(e.results[0][0].transcript);
    r.onend = () => setListening(false);
    r.start();
  }

  const change = (dish_id: string, quantity: number) =>
    api("cart", "POST", { dish_id, quantity, mode: "set" }).then(setCart).catch((e) => add({ kind: "meta", text: e.message }));

  const empty = !items.length;
  const count = cart?.items.reduce((n: number, l: any) => n + l.quantity, 0) ?? 0;
  const latestPreview = items.findLast((x) => x.kind === "preview");

  return (
    <main className="app">
      {!!party && <Confetti key={party} />}
      <section>
        <div className="chat" aria-live="polite">
          {empty && (
            <div className="hero">
              <div className="hero-top">
                <h1>
                  {HEADLINE.map((w, i) => (
                    <span key={i} className={i >= 3 ? "hot" : ""} style={{ animationDelay: `${i * 80}ms` }}>{w}&nbsp;</span>
                  ))}
                </h1>
                <Orb size={92} />
              </div>
              <p className="muted">{hello?.line ?? "Ask in English or Hinglish, by typing or speaking."} I never order without your yes.</p>
              <div className="ideas stagger">
                {(hello?.chips ?? []).map((c) => (
                  <button key={c} className="idea" disabled={busy} onClick={() => send(c)}>
                    <DishArt name={c} /><span>{c}</span>
                  </button>
                ))}
              </div>
              <div className="ticker" aria-hidden>
                {[0, 1].map((n) => (
                  <ul key={n}>{DISHES.map((d) => <li key={d}><DishArt name={d} size={26} />{d}</li>)}</ul>
                ))}
              </div>
            </div>
          )}
          {items.map((item, i) => {
            if (item.kind === "user" || item.kind === "assistant") {
              return (
                <div key={i} className={`line ${item.kind}`}>
                  {item.kind === "assistant" && <Orb size={28} />}
                  <div className="msg">{item.text}</div>
                </div>
              );
            }
            if (item.kind === "meta") return <div key={i} className={item.live ? "meta status" : "meta"}>{item.text}</div>;
            if (item.kind === "track") {
              return (
                <div key={i} className="card" style={{ marginBottom: 0 }}>
                  <div className="spread"><h3>{item.order.restaurant}</h3><span className="pill">about {item.order.eta_minutes} min</span></div>
                  <Tracker status={item.order.status} />
                </div>
              );
            }
            if (item.kind === "tool") {
              return (
                <div key={i} className="trace">
                  <ol>
                    {item.calls.map((c, n) => (
                      <li key={n} className={c.ok ? "" : "fail"} style={{ animationDelay: `${n * 90}ms` }}>
                        <b><Icon name={c.ok ? "check" : "cross"} size={11} /></b>{label(c.name)}
                      </li>
                    ))}
                  </ol>
                  <details>
                    <summary>What Genie did</summary>
                    {item.calls.map((c, n) => <pre key={n}>{c.name}({JSON.stringify(c.args)}) → {c.summary} [{c.ms}ms]</pre>)}
                  </details>
                </div>
              );
            }
            if (item.kind !== "preview") return null;
            const p = item.preview;
            const open = latestPreview === item && cart?.items.length > 0;
            return (
              <div key={i} className="receipt">
                <div className="spread"><h3>{p.restaurant}</h3><span className="pill">about {p.eta_minutes} min</span></div>
                {p.items.map((l: any) => (
                  <div className="item" key={l.dish_id + l.eater}>
                    <DishArt name={l.name} size={36} /><span>{l.quantity} × {l.name}{l.eater && ` (${l.eater})`}</span><span className="num">₹{l.line_total}</span>
                  </div>
                ))}
                <div className="total"><span>Total</span><Money value={p.total} /></div>
                <ul>
                  {p.checks.map((c: string, n: number) => <li key={c} style={{ animationDelay: `${0.45 + n * 0.1}s` }}><Icon name="check" size={16} />{c}</li>)}
                </ul>
                {open && (
                  <div className="row">
                    <button className="primary" disabled={busy} onClick={() => send("yes")}>Yes, order it</button>
                    <button disabled={busy} onClick={() => send("no")}>Not yet</button>
                    {p.approval_path && <a href={p.approval_path} target="_blank">Approve first →</a>}
                  </div>
                )}
              </div>
            );
          })}
          {busy && <div className="typing"><Orb size={28} busy /><span className="dots"><i /><i /><i /></span>Checking menus and your rules</div>}
          <div ref={end} />
        </div>
        <div className="dock">
          {!!count && <a className="pill cart-jump" href="#cart"><Icon name="cart" size={14} />{count} in cart · ₹{cart.total}</a>}
          {!empty && (
            <div className="chips">
              {["make it two", "something less spicy instead", "where is my order", "my usual"].map((c) => (
                <button key={c} disabled={busy} onClick={() => send(c)}>{c}</button>
              ))}
            </div>
          )}
          <form className="composer" onSubmit={(e) => { e.preventDefault(); send(text); }}>
            <input value={text} onChange={(e) => setText(e.target.value)} maxLength={500} placeholder="something spicy under ₹300, no peanuts" aria-label="Message Genie" />
            <button type="button" className={`icon${listening ? " listening" : ""}`} onClick={listen} aria-pressed={listening} title="Speak your order"><Icon name="mic" /></button>
            <button type="button" className="icon" onClick={() => setVoice(!voice)} aria-pressed={voice} title="Read replies aloud"><Icon name="sound" /></button>
            <button className="primary icon" disabled={busy} title="Send"><Icon name="send" /></button>
          </form>
        </div>
      </section>
      <aside className="side card" id="cart">
        <div className="spread"><h2><Icon name="cart" /> Your cart</h2>{!!count && <span className="pill" key={count}>{count} item{count > 1 ? "s" : ""}</span>}</div>
        {!count && (
          <div className="empty">
            <DishArt name="thali" size={72} />
            <p className="muted" style={{ marginTop: ".8rem" }}>Nothing here yet. Ask for a craving and Genie fills it.</p>
          </div>
        )}
        {cart?.restaurant && <p className="muted">{cart.restaurant.name}{cart.eta_minutes && ` · about ${cart.eta_minutes} min`}</p>}
        {cart?.items.map((l: any) => (
          <div className="cart-line" key={l.dish_id + l.eater}>
            <DishArt name={l.name} />
            <div>
              <div>{l.name} {l.eater && <span className="pill">{l.eater}</span>}</div>
              {l.eater ? <span className="muted">× {l.quantity}</span> : (
                <div className="stepper">
                  <button onClick={() => change(l.dish_id, l.quantity - 1)} aria-label={`One less ${l.name}`}>−</button>
                  <output key={l.quantity}>{l.quantity}</output>
                  <button onClick={() => change(l.dish_id, l.quantity + 1)} aria-label={`One more ${l.name}`}>+</button>
                </div>
              )}
            </div>
            <span className="num">₹{l.line_total}</span>
          </div>
        ))}
        {!!count && (
          <>
            <div className="total"><span>Total</span><Money value={cart.total} /></div>
            {cart.budget && (
              <>
                <div className={`meter${cart.total > cart.budget ? " over" : ""}`}><i style={{ transform: `scaleX(${Math.min(1, cart.total / cart.budget)})` }} /></div>
                <div className="muted">{cart.total > cart.budget ? `₹${cart.total - cart.budget} over` : `₹${cart.budget - cart.total} left of`} your ₹{cart.budget} budget</div>
              </>
            )}
            <div className="row" style={{ marginTop: ".8rem" }}>
              <button className="primary" disabled={busy} onClick={() => send("checkout")}>Checkout</button>
              <button onClick={() => api("group", "POST").then((r) => setShare(location.origin + r.path)).catch((e) => add({ kind: "meta", text: e.message }))}>Group order</button>
              <button onClick={() => api("cart", "DELETE").then(setCart)}>Clear</button>
            </div>
            {share && <p className="muted">Send friends this link:<br /><a href={share} target="_blank">{share}</a></p>}
          </>
        )}
        {!!cart?.excluded_allergens.length && <p className="muted" style={{ marginTop: ".8rem" }}>Never adding: {cart.excluded_allergens.map(label).join(", ")}</p>}
      </aside>
    </main>
  );
}
