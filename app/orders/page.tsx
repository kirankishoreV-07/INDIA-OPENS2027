"use client";
import { useEffect, useState } from "react";
import { api } from "../components/api";
import { DishArt, Tracker } from "../components/Art";

export default function Orders() {
  const [orders, setOrders] = useState<any[] | null>(null);
  const [error, setError] = useState("");
  const load = () => api("orders").then(setOrders).catch((e) => setError(e.message));
  useEffect(() => {
    load();
    const timer = setInterval(load, 5000);
    return () => clearInterval(timer);
  }, []);

  return (
    <main className="narrow">
      <h1>Your orders</h1>
      <div className="stagger">
      {error && <p className="bad">{error}</p>}
      {orders?.length === 0 && <p>No orders yet. <a href="/">Ask Genie for something.</a></p>}
      {orders?.map((o) => (
        <div className="card lift" key={o.order_id}>
          <div className="row" style={{ flexWrap: "nowrap" }}><DishArt name={o.items[0].name} /><h3 style={{ marginRight: "auto" }}>{o.restaurant}</h3><b className="num">₹{o.total}</b></div>
          <div className="muted">{o.items.map((i: any) => `${i.quantity} × ${i.name}${i.eater ? ` (${i.eater})` : ""}`).join(", ")}</div>
          <Tracker status={o.status} />
          <div className="spread">
            <span className={o.status === "CANCELLED" ? "bad" : "muted"}>{o.status === "CANCELLED" ? "Cancelled" : new Date(o.placed_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</span>
            {o.can_cancel && <button onClick={() => api(`orders/${o.order_id}/cancel`, "POST").then(load).catch((e) => setError(e.message))}>Cancel</button>}
          </div>
        </div>
      ))}
      </div>
    </main>
  );
}
