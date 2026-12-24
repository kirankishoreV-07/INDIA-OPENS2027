/** The planner used when no model is available. Same tools, same safety layer. */
import { allRestaurants } from "../services/catalog";
import { usualOrder } from "../services/memory";
import type { User } from "../domain/types";
import type { CallTool } from "./mcp";
import type { Intent } from "./parse";

const rupees = (n: number) => `₹${n}`;

function describe(d: any, restaurant: string) {
  return `${d.name} from ${restaurant} (${rupees(d.price)}, about ${d.eta_minutes} min, ★${d.rating})`;
}

export function filtersFor(i: Intent) {
  const quantity = i.quantity ?? 1;
  return {
    query: i.dish,
    cuisine: i.cuisine,
    min_spice: i.spice === "hot" ? 4 : undefined,
    max_spice: i.spice === "mild" ? 2 : i.light ? 3 : undefined,
    max_price: i.maxTotal ? Math.floor(i.maxTotal / quantity) : undefined,
    max_eta_minutes: i.maxEta,
    limit: 8,
  };
}

const clean = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

export async function runRules(user: User, intent: Intent, call: CallTool): Promise<string> {
  if (intent.track) {
    const r = await call("track_order");
    return r.ok ? `Your order from ${r.data.restaurant} is ${r.data.status.replaceAll("_", " ").toLowerCase()}.` : "You have no orders yet.";
  }
  if (intent.cancel) {
    const last = await call("track_order");
    if (!last.ok) return "There is no order to cancel.";
    const r = await call("cancel_order", { order_id: last.data.order_id });
    return r.ok ? `Cancelled your order from ${r.data.restaurant}.` : r.data.message;
  }

  const cart = (await call("view_cart")).data;
  if (intent.showCart) return cart.items.length ? `Your cart total is ${rupees(cart.total)}.` : "Your cart is empty.";

  if (intent.setQuantity !== undefined) {
    if (cart.items.length > 1 && !intent.dish) return `Which one should I make ${intent.setQuantity}: ${cart.items.map((x: any) => x.name).join(" or ")}?`;
    const line = cart.items.find((x: any) => intent.dish && x.name.toLowerCase().includes(intent.dish)) ?? cart.items.at(-1);
    const r = await call("add_to_cart", { dish_id: line.dish_id, quantity: intent.setQuantity, mode: "set" });
    return r.ok ? `Updated: ${intent.setQuantity} × ${line.name}.` : r.data.message;
  }

  if (intent.swap || intent.remove) {
    const target = (intent.swap ?? intent.remove)!;
    const line = cart.items.find((x: any) => target.split(" ").some((w) => x.name.toLowerCase().includes(w)));
    if (!line) return `I don't see "${target}" in your cart.`;
    if (intent.remove) {
      await call("add_to_cart", { dish_id: line.dish_id, quantity: 0, mode: "set" });
      return `Removed ${line.name}.`;
    }
    const menu = await call("get_menu", { restaurant_id: cart.restaurant.id });
    const safe = menu.data.dishes
      .filter((d: any) => d.id !== line.dish_id && (intent.spice !== "mild" || d.spice_level < line.spice_level) && (intent.spice !== "hot" || d.spice_level > line.spice_level))
      .sort((a: any, b: any) => Math.abs(a.price - line.unit_price) - Math.abs(b.price - line.unit_price) || b.rating - a.rating);
    // "Swap the paneer" should not bring back more paneer, unless that is all there is.
    const different = safe.filter((d: any) => !d.name.toLowerCase().includes(target));
    const pool = different.length ? different : safe;
    const affordable = pool.filter((d: any) => !cart.budget || cart.total - line.line_total + d.price * line.quantity <= cart.budget);
    const options = affordable.length ? affordable : pool;
    if (!options.length) return `I couldn't find a safe swap for ${line.name} at ${cart.restaurant.name}.`;
    await call("add_to_cart", { dish_id: options[0].id, quantity: line.quantity });
    await call("add_to_cart", { dish_id: line.dish_id, quantity: 0, mode: "set" });
    return `Swapped ${line.name} for ${options[0].name}.`;
  }

  if (intent.usual) {
    const usual = await usualOrder(user, intent.restaurant ?? intent.dish);
    if (!usual) return "I don't have a past order to repeat yet. What would you like?";
    for (const item of usual.items) await call("add_to_cart", { dish_id: item.dish_id, quantity: item.quantity, replace_cart: true });
    return `Your usual from ${usual.restaurant} is in the cart.`;
  }

  const quantity = intent.quantity ?? 1;
  const add = async (d: any, restaurant: string) => {
    const r = await call("add_to_cart", { dish_id: d.id, quantity, replace_cart: true });
    if (!r.ok) return r.data.message as string;
    return `Added ${quantity > 1 ? `${quantity} × ` : ""}${describe(d, restaurant)}. Say "swap it for something else" to change it.`;
  };

  if (intent.restaurant) {
    const match = (await allRestaurants()).find((r) => r.name.toLowerCase() === intent.restaurant);
    if (match) {
      const menu = await call("get_menu", clean({ restaurant_id: match.id, query: intent.dish }));
      if (!menu.ok) return menu.data.message;
      if (!menu.data.can_order) return `${match.name} can't take your order right now (closed or outside your city). Want something similar nearby?`;
      const pick = [...menu.data.dishes].sort((a: any, b: any) => b.rating - a.rating)[0];
      return pick ? add(pick, match.name) : `Nothing on ${match.name}'s menu is safe for your diet and allergies.`;
    }
  }

  const filters = clean(filtersFor(intent));
  let found = (await call("search_restaurants", filters)).data;
  // Not every city has a dessert shop, but sweets are sold elsewhere too.
  if (!found.restaurants?.length && intent.cuisine === "Desserts") {
    for (const sweet of ["rasmalai", "gulab jamun", "custard", "brownie", "chikki"]) {
      const other = (await call("search_restaurants", clean({ ...filters, cuisine: undefined, query: sweet }))).data;
      if (other.restaurants?.length) {
        found = other;
        break;
      }
    }
  }
  if (found.restaurants?.length) return add(found.restaurants[0].dishes[0], found.restaurants[0].name);

  const wanted = intent.dish ?? intent.cuisine ?? "that";
  if (found.blocked_count > 0 && !found.suggestions.some((s: any) => !s.remove.includes("query") && !s.remove.includes("cuisine"))) {
    const other = (await call("search_restaurants", clean({ ...filters, query: undefined, cuisine: undefined }))).data;
    const options = other.restaurants.slice(0, 3).map((r: any) => describe(r.dishes[0], r.name));
    return `I can't offer ${wanted}: every match breaks your diet or allergies.${options.length ? ` Safe alternatives: ${options.join("; ")}. Want one of these?` : ""}`;
  }
  if (found.suggestions.length) {
    const ideas = found.suggestions.slice(0, 2).map((s: any) => `${s.change} (${s.gives} options, e.g. ${s.example})`);
    return `Nothing matches all of that${found.blocked_count ? " safely" : ""}. I could ${ideas.join(", or ")}. Which should I do?`;
  }
  return `I couldn't find ${wanted} that is safe for you in ${user.city}. What else would you like?`;
}
