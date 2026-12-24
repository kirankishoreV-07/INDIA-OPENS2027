"use client";
import { useEffect, useRef, useState } from "react";
import { api, label } from "./components/api";
import { DishArt, Icon, Money, Orb, Tracker } from "./components/Art";
import { HoldButton } from "./components/HoldButton";
import { Thali, type Plate, type PlateDish } from "./components/Thali";

type Item =
  | { kind: "user" | "assistant"; text: string }
  | { kind: "tool"; calls: { name: string; args: unknown; ok: boolean; summary: string; ms: number }[] }
  | { kind: "preview"; preview: any }
  | { kind: "meta"; text: string; live?: boolean }
  | { kind: "track"; order: any };

const FINAL = ["DELIVERED", "CANCELLED"];
const STATUS_LINE: Record<string, string> = {
  PLACED: "Sent to the kitchen", ACCEPTED: "The kitchen said yes", PREPARING: "Cooking now", OUT_FOR_DELIVERY: "On the way to you",
  DELIVERED: "Delivered. Eat while it's hot", CANCELLED: "Order cancelled",
};

export default function Genie() {
  const [items, setItems] = useState<Item[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [cart, setCart] = useState<any>(null);
  const [hello, setHello] = useState<{ line: string; chips: string[] } | null>(null);
  const [voice, setVoice] = useState(false);
  const [listening, setListening] = useState(false);
  const [share, setShare] = useState("");
  const [plate, setPlate] = useState<Plate | null>(null);
  const [stale, setStale] = useState(false);
  const [sent, setSent] = useState<string[]>([]);
  const [serving, setServing] = useState<any>(null);
  const [clash, setClash] = useState<PlateDish | null>(null);
  const asked = useRef(0);
  const end = useRef<HTMLDivElement>(null);
  const history = useRef<{ role: "user" | "assistant"; text: string }[]>([]);
  const sources = useRef<EventSource[]>([]);

  const loadCart = () => api("cart").then(setCart).catch(() => {});
  useEffect(() => {
    loadCart();
    api("suggestions").then(setHello).catch(() => {});
    // Pick up an order that was already on its way before a reload.
    api("orders").then(([latest]) => { if (latest && !FINAL.includes(latest.status)) follow(latest); }).catch(() => {});
    // Friends may be adding from a group link, so keep the panel fresh.
    const timer = setInterval(loadCart, 6000);
    return () => { clearInterval(timer); sources.current.forEach((s) => s.close()); };
  }, []);
  useEffect(() => {
    if (items.length) end.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [items, cart?.items.length]);

  // Re-sort the plate as the person types. Slow answers to old text are ignored.
  const limits = cart?.excluded_allergens.join() ?? "";
  useEffect(() => {
    const turn = ++asked.current;
    const timer = setTimeout(async () => {
      try {
        const messages = [text, ...sent];
        let next = await api("plate", "POST", { messages, dishes: !plate });
        if (!next.dishes && next.bowls.length === plate?.dishes.length && next.city === plate?.city) next.dishes = plate!.dishes;
        else if (!next.dishes) next = await api("plate", "POST", { messages, dishes: true });
        if (turn !== asked.current) return;
        setPlate(next);
        setStale(false);
      } catch {
        if (turn === asked.current) setStale(true);
      }
    }, plate ? 160 : 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, sent, limits]);

  const add = (item: Item) => setItems((all) => [...all, item]);

  function speak(line: string) {
    if (!voice || !("speechSynthesis" in window)) return;
    const u = new SpeechSynthesisUtterance(line.replace(/₹/g, " rupees "));
    u.lang = "en-IN";
    speechSynthesis.speak(u);
  }

  /** Live order status, pushed into the chat and shown on a moving tracker. */
  function follow(order: any) {
    setServing(order);
    add({ kind: "track", order });
    const source = new EventSource(`/api/orders/${order.order_id}/stream`);
    sources.current.push(source);
    let last = order.status;
    source.onmessage = (e) => {
      const next = JSON.parse(e.data);
      setItems((all) => all.map((i) => (i.kind === "track" && i.order.order_id === next.order_id ? { kind: "track", order: next } : i)));
      setServing((now: any) => (now?.order_id === next.order_id ? next : now));
      if (next.status !== last) add({ kind: "meta", live: true, text: `${next.restaurant}: ${label(next.status.toLowerCase())}` });
      last = next.status;
      if (last === "DELIVERED" || last === "CANCELLED") source.close();
    };
  }

  async function send(message: string) {
    if (!message.trim() || busy) return;
    setBusy(true);
    setText("");
    setClash(null);
    setSent((all) => [message, ...all].slice(0, 6));
    // Asking for food again puts the menu back on the plate. The order stays tracked in the chat.
    if (serving && !/\b(where|track|status|cancel|kahan)\b/i.test(message)) setServing(null);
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
          else if (e.type === "order") { follow(e.order); setSent([]); }
          else if (e.type === "done") {
            const who = e.engine === "model" ? "AI model" : e.engine === "rules" ? "built-in planner" : "safety code";
            add({ kind: "meta", text: `${who} · ${e.toolCalls} tool calls · ${(e.ms / 1000).toFixed(1)}s${e.note ? ` · ${e.note}` : ""}` });
          }
        }
      }
      history.current.push({ role: "user", text: message }, { role: "assistant", text: replies.join("\n") });
    } catch (err) {
      // A dropped connection says nothing about whether the server finished.
      const dropped = err instanceof TypeError;
      add({ kind: "assistant", text: dropped ? "The connection dropped before I could finish. Check My orders before you try again." : (err as Error).message });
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

  function pick(d: PlateDish, replace_cart = false) {
    setClash(null);
    // The limits on screen travel with the dish, so the server applies them too.
    api("cart", "POST", { dish_id: d.id, quantity: 1, replace_cart, exclude_allergens: plate?.avoiding })
      .then((c) => { setCart(c); add({ kind: "meta", text: `Added ${d.name} from ${d.restaurant}` }); })
      .catch((e) => (e.code === "DIFFERENT_RESTAURANT" ? setClash(d) : add({ kind: "meta", text: e.message })));
  }

  const empty = !items.length;
  const count = cart?.items.reduce((n: number, l: any) => n + l.quantity, 0) ?? 0;
  const latestPreview = items.findLast((x) => x.kind === "preview");
  const kept = plate?.counts.plate ?? 0;

  return (
    <main className={`table${empty ? "" : " talking"}`}>
      <section className="stage">
        <div className="headline" aria-live="polite">
          {serving ? <h1 key={serving.status}>{STATUS_LINE[serving.status]}</h1>
            : !plate ? <h1>{stale ? "The menu did not load" : "Laying the table"}</h1>
            : plate.unclear ? <h1>Which ingredient should I avoid?</h1>
            : kept ? <h1><Money value={kept} prefix="" /> {kept === 1 ? "dish fits" : "dishes fit"} you</h1>
            : <h1>Nothing fits yet</h1>}
          <p className="muted">
            {serving ? `${serving.restaurant}, ₹${serving.total}, about ${serving.eta_minutes} min in total`
              : stale ? "The plate is out of date. You can still chat."
              : plate?.unclear ? "I won't call anything safe until I know."
              : plate?.relax ? `Loosening ${plate.relax.bowl} alone would bring back ${plate.relax.gives}.`
              : plate ? `of ${plate.dishes.length} in ${plate.city}. Type and watch the rest get set aside.` : " "}
          </p>
        </div>
        <Thali plate={plate} picks={cart?.items.map((l: any) => l.dish_id) ?? []} order={serving} stale={stale} onAdd={pick} />
        {!serving && !!plate?.heard.length && <div className="heard"><span className="muted">I heard</span>{plate.heard.map((h) => <span className="pill" key={h}>{h}</span>)}</div>}
        {serving && FINAL.includes(serving.status) && <div className="heard"><button onClick={() => setServing(null)}>Order something else</button></div>}
      </section>
      <section className="talk">
        <div className="chat" aria-live="polite">
          {empty && (
            <div className="welcome stagger">
              <h2>What are you craving?</h2>
              <p className="muted">{hello?.line ?? "Ask in English or Hinglish, by typing or speaking."} Nothing is ordered until you say so.</p>
              {(hello?.chips ?? []).map((c) => (
                <button key={c} className="idea" disabled={busy} onClick={() => send(c)}><DishArt name={c} size={38} /><span>{c}</span></button>
              ))}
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
                    <HoldButton disabled={busy} onDone={() => send("yes")}>Hold to order ₹{p.total}</HoldButton>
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
          {clash && (
            <div className="clash" role="alert">
              <span>Your cart is from {cart?.restaurant?.name}. One order, one kitchen.</span>
              <button className="small primary" onClick={() => pick(clash, true)}>Switch to {clash.restaurant}</button>
              <button className="small" onClick={() => setClash(null)}>Keep my cart</button>
            </div>
          )}
          {!!count && (
            <details className="cart">
              <summary><Icon name="cart" size={18} /><span key={count}>{count} item{count > 1 ? "s" : ""}</span><Money value={cart.total} /></summary>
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
            </details>
          )}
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
    </main>
  );
}
