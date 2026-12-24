/** Public test logins, listed in the README. They hold no real data, so the password is not a secret. */
import { randomUUID } from "node:crypto";
import { CITY_CENTRES } from "../domain/geo";
import type { Allergen, City, Diet } from "../domain/types";
import { hashPassword } from "../services/password";
import type { Db } from ".";

export const DEMO_PASSWORD = "twiggy-demo";
export const DEMO_USERS: { email: string; name: string; diet: Diet; allergens: Allergen[]; city: City; budget: number }[] = [
  { email: "veg@twiggy.test", name: "Veg tester", diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 },
  { email: "jain@twiggy.test", name: "Jain tester", diet: "jain", allergens: ["dairy"], city: "Mumbai", budget: 400 },
  { email: "nonveg@twiggy.test", name: "Non-veg tester", diet: "nonveg", allergens: ["shellfish"], city: "Chennai", budget: 900 },
];

/** The starting profile of a test login, restored each time someone logs in. */
export const demoProfile = (email: string) => {
  const u = DEMO_USERS.find((d) => d.email === email.trim().toLowerCase());
  return u && { ...u, ...CITY_CENTRES[u.city], address: `City centre, ${u.city}`, approval_lock: false };
};

export async function seedDemoUsers(db: Db) {
  const existing = new Set((await db.query<{ email: string }>("SELECT email FROM users WHERE email LIKE '%@twiggy.test'")).map((r) => r.email));
  for (const u of DEMO_USERS.filter((d) => !existing.has(d.email))) {
    const { lat, lng } = CITY_CENTRES[u.city];
    await db.query(
      `INSERT INTO users (id,email,password_hash,name,diet,allergens,city,lat,lng,address,budget,created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT DO NOTHING`,
      [randomUUID(), u.email, hashPassword(DEMO_PASSWORD), u.name, u.diet, JSON.stringify(u.allergens), u.city, lat, lng, `City centre, ${u.city}`, u.budget, Date.now()],
    );
  }
}
