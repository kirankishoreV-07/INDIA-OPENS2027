"use client";
import { useState } from "react";
import { api } from "../components/api";
import { ProfileFields, type Food } from "../components/ProfileFields";
import { DishArt, Orb } from "../components/Art";

export default function Login() {
  const [mode, setMode] = useState<"guest" | "signup" | "login">("guest");
  const [food, setFood] = useState<Food>({ diet: "veg", allergens: [], city: "Bengaluru", budget: 500 });
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (mode === "login") await api("auth/login", "POST", { email, password });
      else await api(`auth/${mode}`, "POST", mode === "signup" ? { ...food, email, password } : food);
      const next = new URLSearchParams(location.search).get("next");
      // Only same-site paths, so the link cannot send a signed-in user elsewhere.
      location.assign(next && /^\/(?![\/\\])/.test(next) ? next : "/");
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <main className="split">
      <section className="hero stagger">
        <Orb size={84} />
        <h1 style={{ marginTop: "1.2rem" }}>Food, ordered by asking.</h1>
        <p className="muted">Tell Genie what you want. It respects your diet, allergies and budget, and never orders without your yes.</p>
        <div className="plates" aria-hidden>
          {[["Paneer Biryani", 6, 18, 104, 0], ["Mysore Masala Dosa", 34, 96, 128, 1.1], ["Rasmalai", 68, 8, 92, 2.2], ["Prawn Curry", 4, 160, 80, 0.6], ["Quinoa Salad", 70, 140, 100, 1.7]].map(([n, x, y, s, d]) => (
            <div key={n} style={{ left: `${x}%`, top: Number(y), animationDelay: `${d}s` }}><DishArt name={String(n)} size={Number(s)} /></div>
          ))}
        </div>
      </section>
      <section className="stagger">
      <div className="tabs">
        {(["guest", "signup", "login"] as const).map((m) => (
          <button key={m} aria-pressed={mode === m} onClick={() => setMode(m)}>
            {m === "guest" ? "Try as guest" : m === "signup" ? "Sign up" : "Log in"}
          </button>
        ))}
      </div>
      <form className="card" onSubmit={submit}>
        {mode !== "guest" && (
          <>
            <label>Email<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" /></label>
            <label>Password<input type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === "signup" ? "new-password" : "current-password"} /></label>
          </>
        )}
        {mode !== "login" && <ProfileFields value={food} onChange={setFood} />}
        {mode === "login" && (
          <p className="muted">
            Just testing? <button type="button" onClick={() => { setEmail("veg@twiggy.test"); setPassword("twiggy-demo"); }}>Fill in the test login</button>
          </p>
        )}
        {error && <p className="bad">{error}</p>}
        <button className="primary" disabled={busy} style={{ width: "100%" }}>{busy ? "One moment…" : mode === "login" ? "Log in" : "Start ordering"}</button>
      </form>
      </section>
    </main>
  );
}
