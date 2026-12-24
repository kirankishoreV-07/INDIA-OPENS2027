import { createHash } from "node:crypto";
import { query } from "../db";
import { etaMinutes } from "../domain/geo";
import { rulesFor, violation } from "../domain/safety";
import { AppError, type Allergen, type CartItem, type Constraints, type Diet, type Eater, type User } from "../domain/types";
import { catalogue } from "./catalog";

export interface Cart {
  restaurant_id: string | null;
  items: CartItem[];
  constraints: Constraints;
  group_code: string | null;
}

export async function loadCart(userId: string): Promise<Cart> {
  const [row] = await query<{ restaurant_id: string | null; items: string; constraints: string; group_code: string | null }>(
    "SELECT restaurant_id,items,constraints,group_code FROM carts WHERE user_id=$1", [userId],
  );
  if (!row) return { restaurant_id: null, items: [], constraints: {}, group_code: null };
  return { ...row, items: JSON.parse(row.items), constraints: JSON.parse(row.constraints) };
}

export async function saveCart(userId: string, c: Cart) {
  await query(
    `INSERT INTO carts (user_id,restaurant_id,items,constraints,group_code) VALUES ($1,$2,$3,$4,$5)
     ON CONFLICT (user_id) DO UPDATE SET restaurant_id=$2, items=$3, constraints=$4, group_code=$5`,
    [userId, c.restaurant_id, JSON.stringify(c.items), JSON.stringify(c.constraints), c.group_code],
  );
}

/** Changes whenever anything a user agreed to changes: items, quantities, eaters, total or address. */
export function cartHash(user: User, cart: Cart, total: number) {
  const items = cart.items.map((i) => [i.dish_id, i.quantity, i.eater?.name ?? ""]).sort();
  return createHash("sha256").update(JSON.stringify([cart.restaurant_id, items, total, user.address, user.lat, user.lng])).digest("hex");
}

export async function viewCart(user: User) {
  const cart = await loadCart(user.id);
  const { restaurants, dishes } = await catalogue();
  const r = cart.restaurant_id ? restaurants.get(cart.restaurant_id)! : null;
  const items = cart.items.map((i) => {
    const d = dishes.get(i.dish_id)!;
    return {
      dish_id: d.id, name: d.name, quantity: i.quantity, unit_price: d.price, line_total: d.price * i.quantity,
      veg_type: d.veg_type, spice_level: d.spice_level, allergens: d.allergens, eater: i.eater?.name ?? null,
    };
  });
  const total = items.reduce((n, i) => n + i.line_total, 0);
  const eta = r && items.length ? Math.max(...cart.items.map((i) => etaMinutes(dishes.get(i.dish_id)!.prep_minutes, r, user))) : null;
  return {
    restaurant: r ? { id: r.id, name: r.name, is_open: r.is_open } : null,
    items, total, eta_minutes: eta,
    budget: cart.constraints.max_total ?? user.budget,
    excluded_allergens: rulesFor(user, cart.constraints).allergens,
  };
}

export interface AddInput {
  dish_id: string;
  quantity: number;
  mode?: "add" | "set";
  replace_cart?: boolean;
  exclude_allergens?: Allergen[];
  diet?: Diet;
  max_total?: number;
  eater?: Eater;
}

export async function addToCart(user: User, input: AddInput) {
  const cart = await loadCart(user.id);
  const { restaurants, dishes } = await catalogue();
  const dish = dishes.get(input.dish_id);
  if (!dish) throw new AppError("NOT_FOUND", `No dish ${input.dish_id}.`, 404);
  const r = restaurants.get(dish.restaurant_id)!;

  // Remember stated limits. Allergens accumulate and are never removed.
  const c = cart.constraints;
  if (input.exclude_allergens?.length) c.exclude_allergens = [...new Set([...(c.exclude_allergens ?? []), ...input.exclude_allergens])];
  if (input.diet) c.diet = rulesFor({ diet: c.diet ?? "nonveg", allergens: [] }, { diet: input.diet }).diets.at(-1);
  if (input.max_total) c.max_total = input.max_total;

  const same = (i: CartItem) => i.dish_id === dish.id && (i.eater?.name ?? "") === (input.eater?.name ?? "");
  const existing = cart.items.find(same);
  const quantity = input.mode === "set" ? input.quantity : (existing?.quantity ?? 0) + input.quantity;

  if (quantity > 0) {
    if (!r.is_open) throw new AppError("RESTAURANT_CLOSED", `${r.name} is closed and cannot take orders.`);
    if (r.city !== user.city) throw new AppError("OUT_OF_AREA", `${r.name} is in ${r.city}; your address is in ${user.city}.`);
    const bad = violation(dish, input.eater ? rulesFor(input.eater) : rulesFor(user, c));
    if (bad) throw new AppError(bad.code, `${bad.reason}. It was not added.`);
    if (quantity > 50) throw new AppError("TOO_MANY", "At most 50 of one dish per order.");
    if (cart.restaurant_id && cart.restaurant_id !== r.id && cart.items.some((i) => !same(i))) {
      if (!input.replace_cart) {
        const current = restaurants.get(cart.restaurant_id)!.name;
        throw new AppError("DIFFERENT_RESTAURANT", `The cart has items from ${current}. Pass replace_cart=true to start over with ${r.name}.`);
      }
      cart.items = [];
    }
    cart.restaurant_id = r.id;
  }

  cart.items = cart.items.filter((i) => !same(i));
  if (quantity > 0) cart.items.push({ dish_id: dish.id, quantity, eater: input.eater });
  if (!cart.items.length) cart.restaurant_id = null;
  await saveCart(user.id, cart);
  return viewCart(user);
}

export async function clearCart(userId: string) {
  await query("UPDATE carts SET restaurant_id=NULL, items='[]', constraints='{}' WHERE user_id=$1", [userId]);
}
