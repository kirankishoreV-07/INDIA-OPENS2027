"use client";
import { use, useState } from "react";
import { api } from "../../components/api";
import { DishArt } from "../../components/Art";
import { ProfileFields, type Food } from "../../components/ProfileFields";

export default function Group({ params }: { params: Promise<{ code: string }> }) {
  const { code } = use(params);
  const [name, setName] = useState("");
  const [food, setFood] = useState<Food>({ diet: "veg", allergens: [] });
  const [view, setView] = useState<any>(null);
  const [error, setError] = useState("");

  const send = (extra: object = {}) =>
    api(`group/${code}`, "POST", { eater: { name, ...food }, ...extra })
      .then((v) => { setView(v); setError(""); })
      .catch((e) => setError(e.message));

  if (!view) {
    return (
      <main className="narrow">
        <h1>Join the group order</h1>
        <form className="card" onSubmit={(e) => { e.preventDefault(); send(); }}>
          <label>Your name<input required maxLength={20} value={name} onChange={(e) => setName(e.target.value)} /></label>
          <ProfileFields value={food} onChange={setFood} withCity={false} />
          {error && <p className="bad">{error}</p>}
          <button className="primary">See the menu for me</button>
        </form>
      </main>
    );
  }
  return (
    <main className="narrow">
      <h1>{view.restaurant}</h1>
      <p className="muted">{view.host}&apos;s order. {view.blocked_count} dishes are hidden because they don&apos;t suit you. Only {view.host} can place it.</p>
      {error && <p className="bad">{error}</p>}
      <div className="card">
        <h3>In the shared cart</h3>
        {view.items.map((i: any, n: number) => <div key={n}>{i.quantity} × {i.name} <span className="pill">{i.eater ?? view.host}</span></div>)}
      </div>
      <div className="menu-grid stagger">
      {view.dishes.map((d: any) => (
        <div className="card lift spread" key={d.id}>
          <DishArt name={d.name} />
          <span style={{ marginRight: "auto" }}>{d.name}<br /><span className="muted">₹{d.price} · spice {d.spice_level}/5</span></span>
          <button onClick={() => send({ dish_id: d.id, quantity: 1 })}>Add</button>
        </div>
      ))}
      </div>
    </main>
  );
}
