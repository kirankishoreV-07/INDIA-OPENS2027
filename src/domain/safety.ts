import type { Allergen, Constraints, Diet, Dish, User } from "./types";

/** Which dishes each diet may eat. */
const ALLOWS: Record<Diet, (d: Dish) => boolean> = {
  jain: (d) => d.veg_type === "veg" && d.jain_friendly,
  veg: (d) => d.veg_type === "veg",
  eggetarian: (d) => d.veg_type !== "nonveg",
  nonveg: () => true,
};

const STRICTNESS: Record<Diet, number> = { nonveg: 0, eggetarian: 1, veg: 2, jain: 3 };

export interface Rules {
  diets: Diet[];
  allergens: Allergen[];
}

/**
 * The rules that apply to a dish: the eater's profile plus anything stated in
 * this conversation. It is a union, so a request can never relax a profile.
 */
export function rulesFor(who: Pick<User, "diet" | "allergens">, c: Constraints = {}): Rules {
  const diets: Diet[] = c.diet && STRICTNESS[c.diet] > STRICTNESS[who.diet] ? [who.diet, c.diet] : [who.diet];
  return { diets, allergens: [...new Set([...who.allergens, ...(c.exclude_allergens ?? [])])] };
}

export type Violation = { code: "DIET_BLOCKED" | "ALLERGEN_BLOCKED"; reason: string };

export function violation(dish: Dish, rules: Rules): Violation | null {
  const hit = dish.allergens.filter((a) => rules.allergens.includes(a));
  if (hit.length) return { code: "ALLERGEN_BLOCKED", reason: `${dish.name} contains ${hit.join(", ")}` };
  const diet = rules.diets.find((d) => !ALLOWS[d](dish));
  if (diet) return { code: "DIET_BLOCKED", reason: `${dish.name} is not allowed for a ${diet} diet` };
  return null;
}
