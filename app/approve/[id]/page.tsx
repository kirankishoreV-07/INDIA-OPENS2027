"use client";
import { use, useEffect, useState } from "react";
import { api } from "../../components/api";

export default function Approve({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState("");
  const load = () => api(`approvals/${id}`).then(setData).catch((e) => setError(e.message));
  useEffect(() => { load(); }, [id]);
  const decide = (approve: boolean) => api(`approvals/${id}`, "POST", { approve }).then(load).catch((e) => setError(e.message));

  return (
    <main className="narrow">
      <h1>Approve an order</h1>
      {error && <p className="bad">{error}</p>}
      {data && (
        <div className="receipt">
          <h3>{data.preview.restaurant}</h3>
          {data.preview.items.map((i: any) => <div className="spread" key={i.dish_id + i.eater}><span>{i.quantity} × {i.name}</span><span>₹{i.line_total}</span></div>)}
          <div className="spread total"><span>Total</span><span>₹{data.preview.total}</span></div>
          <p className="muted">To {data.preview.address}, about {data.preview.eta_minutes} minutes.</p>
          {data.status === "pending" ? (
            <div className="row">
              <button className="primary" onClick={() => decide(true)}>Approve</button>
              <button onClick={() => decide(false)}>Reject</button>
            </div>
          ) : (
            <p><b>Status: {data.status}.</b> {data.status === "approved" && "Go back to your assistant and tell it to place the order."}</p>
          )}
        </div>
      )}
    </main>
  );
}
