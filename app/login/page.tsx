"use client";
import { useState } from "react";
import { api } from "../components/api";
import { ProfileFields, type Food } from "../components/ProfileFields";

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
    <main className="narrow">
      <h1>Food, ordered by asking.</h1>
      <p className="muted">Tell Genie what you want. It respects your diet, allergies and budget, and never orders without your yes.</p>
      <div className="row" style={{ marginBottom: "1rem" }}>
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
        {error && <p className="bad">{error}</p>}
        <button className="primary" disabled={busy}>{mode === "login" ? "Log in" : "Start ordering"}</button>
      </form>
    </main>
  );
}
