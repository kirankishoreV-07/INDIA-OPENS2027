/**
 * Deterministic reading of a message, English and Hinglish. Used to (1) enforce
 * limits the user states no matter what a model does, (2) decide when to ask,
 * and (3) run the no-model fallback.
 */
import dishes from "../../data/dishes.json";
import type { Allergen, Diet } from "../domain/types";

const NUMBERS: Record<string, number> = {
  one: 1, a: 1, ek: 1, two: 2, do: 2, three: 3, teen: 3, four: 4, char: 4, chaar: 4, five: 5, paanch: 5,
  six: 6, seven: 7, eight: 8, nine: 9, ten: 10, das: 10,
};

const ALLERGEN_WORDS: [Allergen[], string][] = [
  [["peanut"], "peanuts?|groundnuts?|moongphali"],
  [["dairy"], "dairy|milk|lactose|doodh"],
  [["gluten"], "gluten|wheat"],
  [["soy"], "soy|soya"],
  [["egg"], "eggs?|anda"],
  [["shellfish"], "shellfish|prawns?|shrimps?|crab"],
  [["tree_nut"], "tree[ -_]?nuts?|cashews?|almonds?|kaju|badam"],
  [["tree_nut", "peanut"], "nuts?"],
];

const CUISINES: [string, RegExp][] = [
  ["Chinese", /\bchinese\b/], ["Desserts", /\b(desserts?|sweets?|meetha|mithai)\b/], ["Seafood", /\bsea ?food\b/],
  ["South Indian", /\bsouth indian\b/], ["North Indian", /\bnorth indian\b/], ["Street Food", /\b(street food|chaat)\b/],
  ["Healthy", /\bhealthy\b/],
];

const SKIP = new Set(["veg", "special", "regular", "large", "combo", "coastal", "and", "of"]);
const DISH_WORDS = new Set(
  dishes.flatMap((d) => d.name.toLowerCase().replace(/[()]/g, "").split(/\s+/)).filter((w) => !SKIP.has(w)),
);

export interface Intent {
  quantity?: number;
  maxTotal?: number;
  maxEta?: number;
  allergens: Allergen[];
  diet?: Diet;
  spice?: "hot" | "mild";
  cuisine?: string;
  dish?: string;
  restaurant?: string;
  light?: boolean;
  meal?: boolean;
  setQuantity?: number;
  swap?: string;
  remove?: string;
  usual?: boolean;
  track?: boolean;
  cancel?: boolean;
  showCart?: boolean;
  checkout?: boolean;
  unclearAllergy?: boolean;
  clear?: boolean;
}

const num = (s: string) => (/^\d+$/.test(s) ? Number(s) : NUMBERS[s]);
const NUM = `(\\d{1,2}|${Object.keys(NUMBERS).join("|")})`;

export function parse(message: string): Intent {
  const t = ` ${message.toLowerCase().replace(/[’']/g, "").replace(/\s+/g, " ")} `;
  const out: Intent = { allergens: [] };

  for (const [allergens, words] of ALLERGEN_WORDS) {
    const list = `(?:${words})`;
    const said = new RegExp(
      `\\b(?:no|without|bina|avoid|allergic to|allergy to|intolerant to|cant have|cannot have|cant eat|cannot eat|if i eat|if i have)\\s+(?:any |the )?${list}\\b` +
        `|\\b${list}[ -](?:free|allergy|allergic|intolerant|intolerance)\\b|\\b${list} (?:nahi|mat|se allergy)\\b`,
    );
    if (said.test(t)) out.allergens.push(...allergens);
  }
  if (/\b(celiac|coeliac)\b/.test(t)) out.allergens.push("gluten");
  out.allergens = [...new Set(out.allergens)];
  // Sounds like a health restriction we could not map to an allergen: the agent must ask, not guess.
  out.unclearAllergy = (!out.allergens.length && /\b(allerg\w+|intoleran\w+|cant (have|eat)|cannot (have|eat)|reaction to|swell)\b/.test(t)) || undefined;

  if (/\bjain\b/.test(t)) out.diet = "jain";
  else if (/\beggetarian\b/.test(t)) out.diet = "eggetarian";
  else if (!/\bnon[ -]?veg/.test(t) && /\b(veg|vegetarian|shakahari)\b/.test(t)) out.diet = "veg";

  const price =
    /\b(?:under|below|less than|not more than|no more than|within|max|upto|up to|budget(?: of| is)?)\s*(?:₹|rs\.?|inr)?\s*(\d{2,5})(?!\s*(?:min|km))/.exec(t) ??
    /(?:₹|rs\.? ?)?\b(\d{2,5})\s*(?:₹|rs|rupees)?\s*(?:ke andar|se kam|tak)\b/.exec(t);
  if (price) out.maxTotal = Number(price[1]);
  const eta = /\b(\d{1,3})\s*(?:min\b|mins\b|minutes?\b)/.exec(t);
  if (eta) out.maxEta = Number(eta[1]);

  if (/\b(less spicy|not (too |very )?spicy|mild|non[ -]spicy|kam (teekha|tikha|spicy|mirch))\b/.test(t)) out.spice = "mild";
  else if (/\b(spicy|teekha|tikha|hot and|extra mirch)\b/.test(t)) out.spice = "hot";

  out.cuisine = CUISINES.find(([, re]) => re.test(t))?.[0];
  out.light = /\b(light|halka)\b/.test(t) || undefined;
  out.meal = /\b(breakfast|lunch|dinner|snack|food|khana|meal|hungry|bhook|surprise me|anything|kuch bhi|recommend\w*|feed me)\b/.test(t) || undefined;
  out.restaurant = /\bfrom ([a-z ]+? \d{1,3})\b/.exec(t)?.[1];

  const setQty = new RegExp(`\\b(?:make (?:it|that|them)|change (?:it|that|the quantity) to|quantity)\\s+${NUM}\\b|\\b${NUM} kar ?do\\b`).exec(t);
  if (setQty) out.setQuantity = num(setQty[1] ?? setQty[2]);

  const swap = /\b(?:swap|replace|change)\s+(?:the |my )?([a-z ]+?)\s+(?:for|with|to)\b/.exec(t);
  if (swap) out.swap = swap[1].trim();
  const removal = /\b(?:remove|delete|drop|hatao?)\s+(?:the |my )?([a-z ]+)/.exec(t);
  if (removal) out.remove = removal[1].trim();

  out.clear = /\b(clear|empty|reset) (the |my )?cart\b|\bstart over\b/.test(t) || undefined;
  out.usual = /\b(usual|same as (last|before)|reorder|order again|hamesha wala)\b/.test(t) || undefined;
  out.track = /\b(track|where is|wheres|status|kahan)\b.*\b(order|food|khana)\b|\btrack\b/.test(t) || undefined;
  out.cancel = /\bcancel\b.*\border\b|\border cancel\b/.test(t) || undefined;
  out.showCart = /\b(show|view|whats in)\b.*\bcart\b/.test(t) || undefined;
  out.checkout = /\b(check ?out|preview|place (the |my )?order|order (it|this|that|now)|thats all|bas itna)\b/.test(t) || undefined;

  const quantity =
    new RegExp(`\\bfor ${NUM}\\b(?!\\s*(?:min|₹|rs))`).exec(t)?.[1] ??
    new RegExp(`\\b(?:order|get|send|add|want|chahiye|mujhe)\\s+(?:me\\s+)?${NUM}\\b(?!\\s*min)`).exec(t)?.[1] ??
    /^ (\d{1,2}) [a-z]/.exec(t)?.[1] ??
    /^ (ek|do|teen|chaar|char|paanch) [a-z ]*?\b(chahiye|plate|bhej|mangwa|order)\b/.exec(t)?.[1];
  if (quantity && num(quantity)) out.quantity = num(quantity);

  const words = t.replace(/[^a-z ]/g, " ").split(" ").filter(Boolean);
  const negated = new Set<string>();
  words.forEach((w, i) => {
    if (/^(no|without|bina|to)$/.test(words[i - 1] ?? "") || /^(free|allergy)$/.test(words[i + 1] ?? "")) negated.add(w);
  });
  const dish = words
    .map((w) => (DISH_WORDS.has(w) ? w : w.endsWith("s") && DISH_WORDS.has(w.slice(0, -1)) ? w.slice(0, -1) : null))
    .filter((w): w is string => !!w && !negated.has(w) && !negated.has(`${w}s`));
  if (dish.length) out.dish = [...new Set(dish)].join(" ");
  return out;
}

/** Is there anything to search on? "something nice" has nothing. */
export function hasFoodSignal(i: Intent) {
  return !!(i.dish || i.cuisine || i.spice || i.maxTotal || i.maxEta || i.diet || i.restaurant || i.light || i.meal || i.usual || i.allergens.length);
}

const YES = /^(yes|yep|yeah|y|haan?|ha|confirm(ed)?|go ahead|place (it|the order|my order|order)|order kar ?do|do it)([ ,]+(yes|please|confirm|place|it|the|my|this|order|go|ahead|now|ji|bhai|kar|do|₹ ?\d+))*[ .!]*$/i;
const NO = /^(no|nope|nahi|dont|don't|stop|wait|cancel( it| that)?)[ .!]*$/i;

/** Only a plain, unqualified yes counts. "yes but make it two" is an edit, not consent. */
export const isYes = (m: string) => YES.test(m.trim());
export const isNo = (m: string) => NO.test(m.trim());
