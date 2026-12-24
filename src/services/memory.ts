/** Preference memory, derived from order history. Nothing extra is stored. */
import type { User } from "../domain/types";
import { listOrders } from "./orders";

export async function usualOrder(user: User, hint?: string) {
  const past = (await listOrders(user, 50)).filter((o) => o.status !== "CANCELLED");
  const words = (hint ?? "").toLowerCase().split(/\s+/).filter((w) => w.length > 2);
  const matching = words.length
    ? past.filter((o) => words.some((w) => `${o.restaurant} ${o.items.map((i) => i.name).join(" ")}`.toLowerCase().includes(w)))
    : past;
  if (!matching.length) return null;
  const count = new Map<string, number>();
  const key = (o: (typeof past)[number]) => `${o.restaurant_id}:${o.items.map((i) => `${i.dish_id}x${i.quantity}`).sort().join()}`;
  for (const o of matching) count.set(key(o), (count.get(key(o)) ?? 0) + 1);
  // Most repeated first; the list is newest-first, so ties go to the latest.
  const [best] = [...matching].sort((a, b) => count.get(key(b))! - count.get(key(a))!);
  return { restaurant: best.restaurant, items: best.items, times: count.get(key(best))! };
}

export async function favourites(user: User) {
  const past = (await listOrders(user, 50)).filter((o) => o.status !== "CANCELLED");
  const seen = new Map<string, number>();
  for (const o of past) seen.set(o.restaurant, (seen.get(o.restaurant) ?? 0) + 1);
  return [...seen].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([restaurant, orders]) => ({ restaurant, orders }));
}
