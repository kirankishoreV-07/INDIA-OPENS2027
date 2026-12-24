/**
 * Data for the thali: every dish in the user's city, and the first rule that
 * rules each one out. Uses the same safety rules as the cart, so what the
 * screen shows can never disagree with what may be ordered.
 */
import { hasFoodSignal, parse, type Intent } from "../agent/parse";
import { filtersFor } from "../agent/rules";
import { etaMinutes } from "../domain/geo";
import { rulesFor, violation } from "../domain/safety";
import type { Constraints, User } from "../domain/types";
import { loadCart } from "./cart";
import { catalogue, matchesText } from "./catalog";

/** Index 0 is "stays on the plate". Safety comes first, so a bowl never hides an allergy behind a price. */
export const BOWLS = ["plate", "allergy", "diet", "closed", "budget", "time", "craving"] as const;
const FIRST_SOFT = BOWLS.indexOf("budget");

const isEdit = (i: Intent) => !!(i.setQuantity !== undefined || i.swap || i.remove || i.track || i.cancel || i.showCart || i.checkout || i.clear || i.usual);

function heard(i: Intent, c: Constraints): string[] {
  const allergens = [...new Set([...(c.exclude_allergens ?? []), ...i.allergens])];
  const diet = i.diet ?? c.diet;
  return [
    i.dish, i.cuisine, diet && `${diet} only`, i.spice === "hot" ? "spicy" : i.spice === "mild" ? "mild" : undefined, i.light && "light",
    i.maxTotal && `under ₹${i.maxTotal}`, i.maxEta && `within ${i.maxEta} min`, i.quantity && i.quantity > 1 && `for ${i.quantity}`,
    ...allergens.map((a) => `no ${a.replace("_", " ")}`),
  ].filter((x): x is string => !!x);
}

/** `messages` is newest first: what is being typed, then what was sent. Edits like "make it two" are skipped. */
export async function sortPlate(user: User, messages: string[], withDishes = false) {
  const { restaurants, menus } = await catalogue();
  const { constraints } = await loadCart(user.id);
  const intent = messages.map(parse).find((i) => i.unclearAllergy || (hasFoodSignal(i) && !isEdit(i))) ?? parse("");

  const f = filtersFor(intent);
  // Limits only tighten: the profile, this conversation and the words being typed all apply.
  const said = rulesFor({ diet: constraints.diet ?? "nonveg", allergens: constraints.exclude_allergens ?? [] }, { diet: intent.diet, exclude_allergens: intent.allergens });
  const rules = rulesFor(user, { diet: said.diets.at(-1), exclude_allergens: said.allergens });

  const counts = BOWLS.map(() => 0);
  const alone = BOWLS.map(() => 0);
  const dishes: unknown[] = [];
  let bowls = "";
  for (const r of restaurants.values()) {
    if (r.city !== user.city) continue;
    for (const d of menus.get(r.id)!) {
      const eta = etaMinutes(d.prep_minutes, r, user);
      const bad = violation(d, rules);
      const fails = [
        bad?.code === "ALLERGEN_BLOCKED",
        bad?.code === "DIET_BLOCKED",
        !r.is_open,
        !!f.max_price && d.price > f.max_price,
        !!f.max_eta_minutes && eta > f.max_eta_minutes,
        !matchesText(f.query, d, r) || (!!f.cuisine && r.cuisine !== f.cuisine) ||
          (!!f.min_spice && d.spice_level < f.min_spice) || (!!f.max_spice && d.spice_level > f.max_spice),
      ];
      const bowl = fails.indexOf(true) + 1;
      counts[bowl]++;
      if (fails.filter(Boolean).length === 1) alone[bowl]++;
      bowls += bowl;
      if (withDishes) dishes.push({ id: d.id, name: d.name, price: d.price, spice: d.spice_level, eta, rating: d.rating, restaurant: r.name, allergens: d.allergens });
    }
  }
  // When nothing is left: the one soft limit that would free the most. Never diet or allergies.
  const best = alone.reduce((top, n, i) => (i >= FIRST_SOFT && n > (top ? alone[top] : 0) ? i : top), 0);
  return {
    city: user.city,
    bowls,
    counts: Object.fromEntries(BOWLS.map((b, i) => [b, counts[i]])),
    heard: heard(intent, constraints),
    avoiding: rules.allergens,
    diet: rules.diets.at(-1),
    limits: { price: f.max_price ?? null, minutes: f.max_eta_minutes ?? null },
    unclear: !!intent.unclearAllergy,
    relax: !counts[0] && best ? { bowl: BOWLS[best], gives: alone[best] } : null,
    dishes: withDishes ? dishes : undefined,
  };
}
