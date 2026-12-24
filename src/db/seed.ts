import restaurants from "../../data/restaurants.json";
import dishes from "../../data/dishes.json";
import type { Db } from ".";

async function insert(db: Db, table: string, columns: string[], rows: unknown[][]) {
  for (let i = 0; i < rows.length; i += 500) {
    const chunk = rows.slice(i, i + 500);
    let n = 0;
    const values = chunk.map((r) => `(${r.map(() => `$${++n}`).join(",")})`).join(",");
    await db.query(`INSERT INTO ${table} (${columns.join(",")}) VALUES ${values} ON CONFLICT DO NOTHING`, chunk.flat());
  }
}

/** Idempotent: loads the dataset once, keeping the original ids. */
export async function seed(db: Db) {
  const [{ n }] = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM dishes");
  if (n >= dishes.length) return;
  const r = ["id", "name", "city", "cuisine", "description", "lat", "lng", "rating", "open_hours", "is_open", "price_band"];
  await insert(db, "restaurants", r, restaurants.map((x) => r.map((k) => x[k as keyof typeof x])));
  const d = ["id", "restaurant_id", "name", "veg_type", "jain_friendly", "spice_level", "allergens", "price", "prep_minutes", "rating"];
  await insert(db, "dishes", d, dishes.map((x) => d.map((k) => (k === "allergens" ? JSON.stringify(x.allergens) : x[k as keyof typeof x]))));
}
