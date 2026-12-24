export const ALLERGENS = ["dairy", "gluten", "soy", "peanut", "tree_nut", "egg", "shellfish"] as const;
export type Allergen = (typeof ALLERGENS)[number];
export const DIETS = ["veg", "jain", "eggetarian", "nonveg"] as const;
export type Diet = (typeof DIETS)[number];
export const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"] as const;
export type City = (typeof CITIES)[number];

export const HIGH_VALUE_LIMIT = 2000;
export const CONFIRMATION_TTL_MS = 5 * 60_000;

export interface Restaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

export interface Dish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean;
  spice_level: number;
  allergens: Allergen[];
  price: number;
  prep_minutes: number;
  rating: number;
}

export interface User {
  id: string;
  email: string | null;
  name: string;
  diet: Diet;
  allergens: Allergen[];
  city: City;
  lat: number;
  lng: number;
  address: string;
  budget: number | null;
  approval_lock: boolean;
}

/** Who will eat an item. Friends in a group order bring their own rules. */
export interface Eater {
  name: string;
  diet: Diet;
  allergens: Allergen[];
}

export interface CartItem {
  dish_id: string;
  quantity: number;
  eater?: Eater;
}

/** Limits stated in this conversation. Diet and allergens can only tighten. */
export interface Constraints {
  exclude_allergens?: Allergen[];
  diet?: Diet;
  max_total?: number;
}

export class AppError extends Error {
  constructor(public code: string, message: string, public status = 400) {
    super(message);
  }
}
