import { randomBytes } from "node:crypto";
import { query } from "../db";
import { CANCELLABLE, statusAt, type Status } from "../domain/lifecycle";
import { rulesFor, violation } from "../domain/safety";
import { AppError, CONFIRMATION_TTL_MS, HIGH_VALUE_LIMIT, type User } from "../domain/types";
import { cartHash, clearCart, loadCart, viewCart } from "./cart";
import { catalogue } from "./catalog";

/** Re-checks every safety rule against the cart as it is right now. */
async function checkCart(user: User) {
  const cart = await loadCart(user.id);
  if (!cart.items.length) throw new AppError("EMPTY_CART", "The cart is empty.");
  const { restaurants, dishes } = await catalogue();
  const r = restaurants.get(cart.restaurant_id!)!;
  if (!r.is_open) throw new AppError("RESTAURANT_CLOSED", `${r.name} is closed and cannot take orders.`);
  if (r.city !== user.city) throw new AppError("OUT_OF_AREA", `${r.name} does not deliver to ${user.city}.`);
  for (const item of cart.items) {
    const bad = violation(dishes.get(item.dish_id)!, item.eater ? rulesFor(item.eater) : rulesFor(user, cart.constraints));
    if (bad) throw new AppError(bad.code, `${bad.reason}. Remove it before ordering.`);
  }
  return cart;
}

export async function previewOrder(user: User, opts: { now?: number } = {}) {
  const now = opts.now ?? Date.now();
  const cart = await checkCart(user);
  const view = await viewCart(user);
  const stated = cart.constraints.max_total;
  if (stated && view.total > stated) {
    throw new AppError("OVER_BUDGET", `Total ₹${view.total} is over the ₹${stated} limit you set. Reduce the cart, or raise max_total if the user agrees.`);
  }
  const limit = stated ?? user.budget;
  const id = `cnf_${randomBytes(12).toString("base64url")}`;
  const high = view.total > HIGH_VALUE_LIMIT;
  const overBudget = !!limit && view.total > limit;
  const preview = {
    confirmation_id: id,
    restaurant: view.restaurant!.name,
    items: view.items,
    total: view.total,
    eta_minutes: view.eta_minutes!,
    address: user.address,
    expires_at: new Date(now + CONFIRMATION_TTL_MS).toISOString(),
    requires_high_value_ack: high,
    requires_budget_ack: overBudget,
    requires_human_approval: user.approval_lock,
    approval_path: user.approval_lock ? `/approve/${id}` : null,
    checks: [
      `No excluded allergen (${view.excluded_allergens.join(", ") || "none listed"})`,
      `Every item suits its eater's diet (yours: ${cart.constraints.diet ?? user.diet})`,
      "Restaurant is open and delivers to your city",
      limit ? (overBudget ? `Over your usual ₹${limit} budget` : `Within ₹${limit} budget`) : "No budget set",
      high ? `Above ₹${HIGH_VALUE_LIMIT}: needs a second yes` : `Under ₹${HIGH_VALUE_LIMIT}`,
    ],
  };
  await query(
    `INSERT INTO confirmations (id,user_id,cart_hash,total,expires_at,approval,snapshot) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [id, user.id, cartHash(user, cart, view.total), view.total, now + CONFIRMATION_TTL_MS,
      user.approval_lock ? "pending" : "not_required", JSON.stringify(preview)],
  );
  return preview;
}

export type Preview = Awaited<ReturnType<typeof previewOrder>>;

interface ConfirmationRow {
  id: string;
  cart_hash: string;
  total: number;
  expires_at: number;
  used_at: number | null;
  approval: string;
  snapshot: string;
  genie_yes: number;
}

export async function getConfirmation(user: User, id: string) {
  const [row] = await query<ConfirmationRow>("SELECT * FROM confirmations WHERE id=$1 AND user_id=$2", [id, user.id]);
  return row ?? null;
}

export async function decideApproval(user: User, id: string, approve: boolean) {
  const rows = await query(
    "UPDATE confirmations SET approval=$3 WHERE id=$1 AND user_id=$2 AND approval='pending' AND used_at IS NULL RETURNING id",
    [id, user.id, approve ? "approved" : "rejected"],
  );
  if (!rows.length) throw new AppError("NOT_FOUND", "Nothing is waiting for approval under that id.", 404);
}

export interface PlaceInput {
  confirmation_id: string;
  acknowledge_high_value?: boolean;
  acknowledge_over_budget?: boolean;
}

export async function placeOrder(user: User, input: PlaceInput) {
  const c = await getConfirmation(user, input.confirmation_id);
  if (!c || c.used_at) {
    throw new AppError("INVALID_CONFIRMATION", "That confirmation id is not valid. Call preview_order and show the user the result first.");
  }
  if (c.expires_at <= Date.now()) throw new AppError("CONFIRMATION_EXPIRED", "That preview expired. Call preview_order again.");
  const cart = await checkCart(user);
  const view = await viewCart(user);
  if (cartHash(user, cart, view.total) !== c.cart_hash) {
    throw new AppError("CART_CHANGED", "The cart or address changed after the preview. Call preview_order again.");
  }
  const preview = JSON.parse(c.snapshot) as Preview;
  if (preview.requires_high_value_ack && !input.acknowledge_high_value) {
    throw new AppError("HIGH_VALUE_CONFIRMATION_REQUIRED", `The total is ₹${c.total}, above ₹${HIGH_VALUE_LIMIT}. Ask the user to confirm this amount again, then pass acknowledge_high_value=true.`);
  }
  if (preview.requires_budget_ack && !input.acknowledge_over_budget) {
    throw new AppError("OVER_BUDGET_CONFIRMATION_REQUIRED", `₹${c.total} is over the user's budget. Ask them, then pass acknowledge_over_budget=true.`);
  }
  if (c.approval === "pending") throw new AppError("HUMAN_APPROVAL_PENDING", `The user must approve this order at ${preview.approval_path} first.`);
  if (c.approval === "rejected") throw new AppError("HUMAN_APPROVAL_REJECTED", "The user rejected this order.");

  // Consume the id and create the order in one statement, so two calls cannot both succeed.
  const orderId = `ord_${randomBytes(9).toString("base64url")}`;
  const placedAt = Date.now();
  const rows = await query(
    `WITH used AS (
       UPDATE confirmations SET used_at=$1 WHERE id=$2 AND user_id=$3 AND used_at IS NULL RETURNING id
     )
     INSERT INTO orders (id,user_id,restaurant_id,items,total,eta_minutes,placed_at,confirmation_id)
     SELECT $4,$3,$5,$6,$7,$8,$1,used.id FROM used RETURNING id`,
    [placedAt, c.id, user.id, orderId, cart.restaurant_id, JSON.stringify(view.items), view.total, view.eta_minutes],
  );
  if (!rows.length) throw new AppError("INVALID_CONFIRMATION", "That confirmation id was already used.");
  await clearCart(user.id);
  return trackOrder(user, orderId);
}

interface OrderRow {
  id: string;
  restaurant_id: string;
  items: string;
  total: number;
  eta_minutes: number;
  placed_at: number;
  cancelled_at: number | null;
}

async function toOrder(row: OrderRow, now: number) {
  const { restaurants } = await catalogue();
  const status: Status = row.cancelled_at ? "CANCELLED" : statusAt(row.placed_at, now);
  return {
    order_id: row.id,
    status,
    restaurant_id: row.restaurant_id,
    restaurant: restaurants.get(row.restaurant_id)!.name,
    items: JSON.parse(row.items) as Awaited<ReturnType<typeof viewCart>>["items"],
    total: row.total,
    eta_minutes: row.eta_minutes,
    placed_at: new Date(row.placed_at).toISOString(),
    can_cancel: CANCELLABLE.includes(status),
  };
}

export async function listOrders(user: User, limit = 20, now = Date.now()) {
  const rows = await query<OrderRow>("SELECT * FROM orders WHERE user_id=$1 ORDER BY placed_at DESC LIMIT $2", [user.id, limit]);
  return Promise.all(rows.map((r) => toOrder(r, now)));
}

export async function trackOrder(user: User, orderId?: string, opts: { now?: number } = {}) {
  const [row] = orderId
    ? await query<OrderRow>("SELECT * FROM orders WHERE id=$1 AND user_id=$2", [orderId, user.id])
    : await query<OrderRow>("SELECT * FROM orders WHERE user_id=$1 ORDER BY placed_at DESC LIMIT 1", [user.id]);
  if (!row) throw new AppError("NOT_FOUND", "No such order.", 404);
  return toOrder(row, opts.now ?? Date.now());
}

export async function cancelOrder(user: User, orderId: string, opts: { now?: number } = {}) {
  const now = opts.now ?? Date.now();
  const order = await trackOrder(user, orderId, { now });
  if (order.status === "CANCELLED") return order;
  if (!order.can_cancel) throw new AppError("TOO_LATE_TO_CANCEL", `The order is already ${order.status}.`);
  await query("UPDATE orders SET cancelled_at=$3 WHERE id=$1 AND user_id=$2", [orderId, user.id, now]);
  return trackOrder(user, orderId, { now });
}
