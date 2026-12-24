import { query } from "../db";
import { etaMinutes } from "../domain/geo";
import { rulesFor, violation } from "../domain/safety";
import { sanitize } from "../domain/sanitize";
import { AppError, type Allergen, type Constraints, type Diet, type Dish, type Restaurant, type User } from "../domain/types";

// The catalogue is read-only reference data, so it is cached per server instance.
let cache: Promise<{ restaurants: Map<string, Restaurant>; dishes: Map<string, Dish>; menus: Map<string, Dish[]> }> | null = null;

export function catalogue() {
  cache ??= (async () => {
    const rs = await query<Restaurant>("SELECT * FROM restaurants ORDER BY id");
    const ds = (await query<Omit<Dish, "allergens"> & { allergens: string }>("SELECT * FROM dishes ORDER BY id"))
      .map((d) => ({ ...d, allergens: JSON.parse(d.allergens) as Allergen[] }));
    const menus = new Map<string, Dish[]>(rs.map((r) => [r.id, []]));
    for (const d of ds) menus.get(d.restaurant_id)!.push(d);
    return { restaurants: new Map(rs.map((r) => [r.id, r])), dishes: new Map(ds.map((d) => [d.id, d])), menus };
  })().catch((e) => {
    cache = null;
    throw e;
  });
  return cache;
}

export const allDishes = async () => [...(await catalogue()).dishes.values()];
export const allRestaurants = async () => [...(await catalogue()).restaurants.values()];

export interface Filters {
  query?: string;
  cuisine?: string;
  veg_only?: boolean;
  diet?: Diet;
  exclude_allergens?: Allergen[];
  max_price?: number;
  min_rating?: number;
  max_eta_minutes?: number;
  min_spice?: number;
  max_spice?: number;
  open_only?: boolean;
  sort?: "best" | "price" | "eta" | "rating";
  limit?: number;
}

export interface DishView extends Dish {
  eta_minutes: number;
}

export interface RestaurantView {
  id: string;
  name: string;
  cuisine: string;
  city: string;
  rating: number;
  is_open: boolean;
  open_hours: string;
  description: string;
  text_flagged: boolean;
  eta_minutes: number;
  dishes: DishView[];
}

/** Every word of the query must appear in the dish name, cuisine or restaurant name. */
export function matchesText(q: string | undefined, d: Dish, r: Restaurant) {
  if (!q) return true;
  const hay = `${d.name} ${r.cuisine} ${r.name}`.toLowerCase();
  return q.toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.includes(w) || (w.endsWith("s") && hay.includes(w.slice(0, -1))));
}

function view(r: Restaurant, user: User, dishes: DishView[]): RestaurantView {
  const clean = sanitize(r.description);
  return {
    id: r.id, name: sanitize(r.name).text, cuisine: r.cuisine, city: r.city, rating: r.rating, is_open: r.is_open,
    open_hours: r.open_hours, description: clean.text, text_flagged: clean.flagged,
    eta_minutes: dishes.length ? Math.min(...dishes.map((d) => d.eta_minutes)) : etaMinutes(15, r, user), dishes,
  };
}

async function run(user: User, f: Filters, constraints: Constraints) {
  const { restaurants, menus } = await catalogue();
  const rules = rulesFor(user, {
    ...constraints,
    diet: f.diet ?? (f.veg_only ? "veg" : constraints.diet),
    exclude_allergens: [...(constraints.exclude_allergens ?? []), ...(f.exclude_allergens ?? [])],
  });
  const results: RestaurantView[] = [];
  let blocked = 0;
  for (const r of restaurants.values()) {
    if (r.city !== user.city) continue;
    if ((f.open_only ?? true) && !r.is_open) continue;
    if (f.cuisine && r.cuisine.toLowerCase() !== f.cuisine.toLowerCase()) continue;
    if (f.min_rating && r.rating < f.min_rating) continue;
    const dishes: DishView[] = [];
    for (const d of menus.get(r.id)!) {
      if (!matchesText(f.query, d, r)) continue;
      if (f.max_price && d.price > f.max_price) continue;
      if (f.min_spice && d.spice_level < f.min_spice) continue;
      if (f.max_spice && d.spice_level > f.max_spice) continue;
      const eta = etaMinutes(d.prep_minutes, r, user);
      if (f.max_eta_minutes && eta > f.max_eta_minutes) continue;
      if (violation(d, rules)) {
        blocked++;
        continue;
      }
      dishes.push({ ...d, eta_minutes: eta });
    }
    if (dishes.length) results.push(view(r, user, dishes));
  }
  return { results, blocked };
}

const SORTS = {
  best: (a: DishView, b: DishView) => b.rating - a.rating || a.price - b.price,
  price: (a: DishView, b: DishView) => a.price - b.price || b.rating - a.rating,
  eta: (a: DishView, b: DishView) => a.eta_minutes - b.eta_minutes || b.rating - a.rating,
  rating: (a: DishView, b: DishView) => b.rating - a.rating || a.price - b.price,
};

export interface Relaxation {
  change: string;
  /** Which filters would be removed. */
  remove: string[];
  gives: number;
  example: string;
}

/** When nothing matches: which single soft limit could be relaxed, and what it buys. Never diet or allergens. */
async function relaxations(user: User, f: Filters, c: Constraints): Promise<Relaxation[]> {
  const tries: [string, Partial<Filters>, boolean][] = [
    ["drop the delivery time limit", { max_eta_minutes: undefined }, !!f.max_eta_minutes],
    ["drop the price limit", { max_price: undefined }, !!f.max_price],
    ["allow any spice level", { min_spice: undefined, max_spice: undefined }, !!(f.min_spice || f.max_spice)],
    ["look beyond that cuisine", { cuisine: undefined }, !!f.cuisine],
    ["try other dishes", { query: undefined }, !!f.query],
    ["accept any rating", { min_rating: undefined }, !!f.min_rating],
  ];
  const out: Relaxation[] = [];
  for (const [change, patch, applies] of tries) {
    if (!applies) continue;
    const found = (await run(user, { ...f, ...patch }, c)).results.flatMap((r) => r.dishes);
    if (!found.length) continue;
    // Report the closest option to what was asked, so the change is as small as possible.
    const best = found.sort("max_price" in patch ? SORTS.price : "max_eta_minutes" in patch ? SORTS.eta : SORTS.best)[0];
    out.push({ change, remove: Object.keys(patch), gives: found.length, example: `${best.name}, ₹${best.price}, ${best.eta_minutes} min` });
  }
  return out;
}

export async function searchRestaurants(user: User, f: Filters, constraints: Constraints = {}) {
  const { results, blocked } = await run(user, f, constraints);
  const sort = SORTS[f.sort ?? "best"];
  for (const r of results) r.dishes.sort(sort);
  results.sort((a, b) => sort(a.dishes[0], b.dishes[0]) || b.rating - a.rating);
  return {
    restaurants: results.slice(0, f.limit ?? 6).map((r) => ({ ...r, dishes: r.dishes.slice(0, 4) })),
    total_matching_dishes: results.reduce((n, r) => n + r.dishes.length, 0),
    blocked_count: blocked,
    suggestions: results.length ? [] : await relaxations(user, f, constraints),
  };
}

export async function getMenu(user: User, restaurantId: string, f: Filters, constraints: Constraints = {}) {
  const { restaurants, menus } = await catalogue();
  const r = restaurants.get(restaurantId);
  if (!r) throw new AppError("NOT_FOUND", `No restaurant ${restaurantId}.`, 404);
  const rules = rulesFor(user, {
    ...constraints,
    diet: f.diet ?? constraints.diet,
    exclude_allergens: [...(constraints.exclude_allergens ?? []), ...(f.exclude_allergens ?? [])],
  });
  const dishes: DishView[] = [];
  const blocked: { id: string; name: string; reason: string }[] = [];
  for (const d of menus.get(r.id)!) {
    const v = violation(d, rules);
    if (v) blocked.push({ id: d.id, name: d.name, reason: v.reason });
    else if ((!f.max_price || d.price <= f.max_price) && matchesText(f.query, d, r)) {
      dishes.push({ ...d, eta_minutes: etaMinutes(d.prep_minutes, r, user) });
    }
  }
  const { dishes: _none, ...restaurant } = view(r, user, dishes);
  return { restaurant, dishes, blocked, blocked_count: blocked.length, can_order: r.is_open && r.city === user.city };
}
