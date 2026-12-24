"use client";
import { useEffect, useState } from "react";
import { api, label } from "../components/api";

const STAGES = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];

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
      {error && <p className="bad">{error}</p>}
      {orders?.length === 0 && <p>No orders yet. <a href="/">Ask Genie for something.</a></p>}
      {orders?.map((o) => (
        <div className="card" key={o.order_id}>
          <div className="spread"><h3>{o.restaurant}</h3><b>₹{o.total}</b></div>
          <div className="muted">{o.items.map((i: any) => `${i.quantity} × ${i.name}${i.eater ? ` (${i.eater})` : ""}`).join(", ")}</div>
          <div className="steps">{STAGES.map((s, i) => <span key={s} className={o.status !== "CANCELLED" && i <= STAGES.indexOf(o.status) ? "on" : ""} />)}</div>
          <div className="spread">
            <span className={o.status === "CANCELLED" ? "bad" : "good"}>{label(o.status.toLowerCase())}</span>
            {o.can_cancel && <button onClick={() => api(`orders/${o.order_id}/cancel`, "POST").then(load).catch((e) => setError(e.message))}>Cancel</button>}
          </div>
        </div>
      ))}
    </main>
  );
}
