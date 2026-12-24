/**
 * Group orders: friends add to the host's cart from a shared link. Each friend's
 * own diet and allergies apply to what they add. Only the host can order.
 */
import { randomBytes } from "node:crypto";
import { query } from "../db";
import { sanitize } from "../domain/sanitize";
import { AppError, type Eater, type User } from "../domain/types";
import { userById } from "./auth";
import { addToCart, loadCart, saveCart, viewCart } from "./cart";
import { catalogue, getMenu } from "./catalog";

export async function startGroup(host: User) {
  const cart = await loadCart(host.id);
  if (!cart.restaurant_id) throw new AppError("EMPTY_CART", "Add one dish first, so friends know which restaurant to order from.");
  cart.group_code ??= randomBytes(9).toString("base64url");
  await saveCart(host.id, cart);
  return { code: cart.group_code, path: `/group/${cart.group_code}` };
}

async function hostOf(code: string) {
  const [row] = await query<{ user_id: string }>("SELECT user_id FROM carts WHERE group_code=$1", [code]);
  const host = row && (await userById(row.user_id));
  const cart = host && (await loadCart(host.id));
  if (!host || !cart?.restaurant_id) throw new AppError("NOT_FOUND", "This group order is no longer open.", 404);
  return { host, restaurantId: cart.restaurant_id };
}

/** A friend's view: the menu filtered for them, plus what is in the shared cart. */
export async function groupView(code: string, eater: Eater) {
  const { host, restaurantId } = await hostOf(code);
  const asEater: User = { ...host, diet: eater.diet, allergens: eater.allergens };
  const menu = await getMenu(asEater, restaurantId, {});
  const cart = await viewCart(host);
  return {
    host: sanitize(host.name).text,
    restaurant: menu.restaurant.name,
    dishes: menu.dishes,
    blocked_count: menu.blocked_count,
    items: cart.items.map((i) => ({ name: i.name, quantity: i.quantity, eater: i.eater })),
  };
}

export async function groupAdd(code: string, eater: Eater, dishId: string, quantity: number) {
  const { host, restaurantId } = await hostOf(code);
  const { dishes } = await catalogue();
  if (dishes.get(dishId)?.restaurant_id !== restaurantId) throw new AppError("WRONG_RESTAURANT", "That dish is not on this order's menu.");
  // The name is shown to the host and reaches the model, so it is treated as untrusted text.
  const name = sanitize(eater.name).text.replace(/[^\p{L}\p{N} .'-]/gu, "").trim().slice(0, 20) || "Friend";
  await addToCart(host, { dish_id: dishId, quantity: Math.min(10, Math.max(0, quantity)), eater: { ...eater, name } });
  return groupView(code, eater);
}
