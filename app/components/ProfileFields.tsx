"use client";
import { ALLERGENS, CITIES, DIETS, label } from "./api";

export interface Food { diet: string; allergens: string[]; city?: string; budget?: number | null }

export function ProfileFields({ value, onChange, withCity = true }: { value: Food; onChange: (v: Food) => void; withCity?: boolean }) {
  const toggle = (a: string) =>
    onChange({ ...value, allergens: value.allergens.includes(a) ? value.allergens.filter((x) => x !== a) : [...value.allergens, a] });
  return (
    <>
      <label>Diet
        <select value={value.diet} onChange={(e) => onChange({ ...value, diet: e.target.value })}>
          {DIETS.map((d) => <option key={d} value={d}>{d}</option>)}
        </select>
      </label>
      <div style={{ marginBottom: ".7rem" }}>
        <div className="muted">Allergies (never added to your cart)</div>
        <div className="row">
          {ALLERGENS.map((a) => (
            <button type="button" key={a} aria-pressed={value.allergens.includes(a)} onClick={() => toggle(a)}>{label(a)}</button>
          ))}
        </div>
      </div>
      {withCity && (
        <>
          <label>City
            <select value={value.city} onChange={(e) => onChange({ ...value, city: e.target.value })}>
              {CITIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </label>
          <label>Usual budget per order (₹)
            <input type="number" min={1} value={value.budget ?? ""} onChange={(e) => onChange({ ...value, budget: e.target.value ? Number(e.target.value) : null })} />
          </label>
        </>
      )}
    </>
  );
}
