import { describe, expect, it } from "vitest";
import { rulesFor, violation } from "../src/domain/safety";
import { createUser } from "../src/services/auth";
import { addToCart } from "../src/services/cart";
import { allDishes } from "../src/services/catalog";
import { sortPlate } from "../src/services/plate";

const user = (extra = {}) => createUser({ name: "Asha", diet: "veg", allergens: ["dairy"], city: "Bengaluru", budget: 500, ...extra });

describe("the thali", () => {
  it("never leaves an unsafe dish on the plate, and explains each bowl", async () => {
    const u = await user();
    const p = await sortPlate(u, ["something spicy under 300, no peanuts"], true);
    const byId = new Map((await allDishes()).map((d) => [d.id, d]));
    const rules = rulesFor(u, { exclude_allergens: ["peanut"] });
    const kept = (p.dishes as { id: string; price: number }[]).filter((_, i) => p.bowls[i] === "0");
    expect(p.bowls).toHaveLength(500);
    expect(Object.values(p.counts).reduce((a, b) => a + b)).toBe(500);
    expect(kept.length).toBe(p.counts.plate);
    expect(kept.length).toBeGreaterThan(0);
    for (const d of kept) {
      expect(violation(byId.get(d.id)!, rules)).toBeNull();
      expect(d.price).toBeLessThanOrEqual(300);
    }
    // Everything on the plate can really be added.
    await expect(addToCart(u, { dish_id: kept[0].id, quantity: 1, exclude_allergens: ["peanut"] })).resolves.toBeTruthy();
    // The limit now lives in the cart, so it still applies to a later message that does not repeat it.
    expect((await sortPlate(u, ["something mild"])).avoiding).toContain("peanut");
  });

  it("only tightens a diet", async () => {
    const jain = await user({ diet: "jain", allergens: [] });
    expect((await sortPlate(jain, ["veg food"])).counts.plate).toBe((await sortPlate(jain, ["food"])).counts.plate);
    const any = await user({ diet: "nonveg", allergens: [] });
    expect((await sortPlate(any, ["veg food"])).counts.diet).toBeGreaterThan(0);
  });

  it("keeps the last request while the user edits, asks about unknown allergies, and offers only soft limits", async () => {
    const u = await user();
    expect((await sortPlate(u, ["make it two", "under 200"])).heard).toContain("under ₹200");
    expect((await sortPlate(u, ["I am allergic to kiwi"])).unclear).toBe(true);
    const none = await sortPlate(u, ["something under 10"]);
    expect(none.counts.plate).toBe(0);
    expect(none.relax?.bowl).toBe("budget");
  });
});
