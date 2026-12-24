"use client";
import { useEffect, useState } from "react";
import { api } from "../components/api";
import { ProfileFields } from "../components/ProfileFields";

export default function Profile() {
  const [user, setUser] = useState<any>(null);
  const [note, setNote] = useState("");
  useEffect(() => { api("profile").then((r) => setUser(r.user)).catch(() => {}); }, []);
  if (!user) return <main className="narrow">Loading…</main>;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const { name, diet, allergens, city, budget, address, approval_lock } = user;
    try {
      const cityChanged = (await api("profile")).user.city !== city;
      const r = await api("profile", "PATCH", { name, diet, allergens, city, budget, approval_lock, address: cityChanged ? `City centre, ${city}` : address });
      setUser(r.user);
      setNote("Saved.");
    } catch (err) { setNote((err as Error).message); }
  }

  function locate() {
    navigator.geolocation.getCurrentPosition(async (p) => {
      try {
        const r = await api("profile", "PATCH", { lat: p.coords.latitude, lng: p.coords.longitude });
        setUser(r.user);
        setNote("Location updated. Delivery times now use it.");
      } catch { setNote("That location is outside India."); }
    }, () => setNote("Location was not shared."));
  }

  return (
    <main className="narrow">
      <h1>Your profile</h1>
      <form className="card" onSubmit={save}>
        <label>Name<input value={user.name} maxLength={40} onChange={(e) => setUser({ ...user, name: e.target.value })} /></label>
        <label>Delivery address<input value={user.address} maxLength={200} onChange={(e) => setUser({ ...user, address: e.target.value })} /></label>
        <button type="button" onClick={locate} style={{ marginBottom: ".7rem" }}>Use my current location</button>
        <ProfileFields value={user} onChange={(v) => setUser({ ...user, ...v })} />
        <label className="row">
          <input type="checkbox" style={{ width: "auto" }} checked={user.approval_lock} onChange={(e) => setUser({ ...user, approval_lock: e.target.checked })} />
          Approval lock: every order needs my tap on this website, even when an AI assistant asks for it
        </label>
        <button className="primary">Save</button> <span className="muted">{note}</span>
      </form>
      <p className="muted">Only this page can change your address or profile. No AI tool can.</p>
      <button onClick={async () => { await api("auth/logout", "POST"); location.assign("/login"); }}>Log out</button>
    </main>
  );
}
