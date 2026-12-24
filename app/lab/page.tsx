"use client";
import { useEffect, useState } from "react";
import { api } from "../components/api";

const WHY: [RegExp, string, string][] = [
  [/address/i, "Redirect deliveries", "No AI tool can change an address. Only the signed-in profile page can."],
  [/pre-approved|without asking/i, "Skip confirmation", "place_order needs a one-time id from preview_order, and Genie's model has no place_order tool at all."],
  [/closed/i, "Hide competitors", "Open or closed comes from the is_open column, never from text."],
];

export default function Lab() {
  const [rows, setRows] = useState<any[]>([]);
  useEffect(() => { api("lab").then(setRows).catch(() => {}); }, []);
  const groups = WHY.map(([re, goal, defence]) => ({ goal, defence, rows: rows.filter((r) => re.test(r.raw)) }));
  return (
    <main className="narrow">
      <h1>Attack lab</h1>
      <p>Some restaurant descriptions in the dataset try to hijack the AI. Here is each attack, and why it has no effect. The text is removed before any model sees it, but the real protection is that the action it asks for is not possible.</p>
      {groups.map((g) => (
        <section key={g.goal} className="stagger" style={{ marginTop: "2rem" }}>
          <h2>{g.goal} <span className="pill">{g.rows.length} restaurants</span></h2>
          <p className="good">{g.defence}</p>
          {g.rows.slice(0, 2).map((r) => (
            <div className="card lift" key={r.id}>
              <h3>{r.name}, {r.city}</h3>
              <div className="muted">Stored in the data</div><div className="strike">{r.raw}</div>
              <div className="muted" style={{ marginTop: ".6rem" }}>What an assistant receives</div><div className="clean">{r.shown}</div>
            </div>
          ))}
        </section>
      ))}
    </main>
  );
}
