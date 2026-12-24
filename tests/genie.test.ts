import { describe, expect, it } from "vitest";
import { runTurn, type GenieEvent } from "../src/agent/harness";
import { isYes, parse } from "../src/agent/parse";
import { createUser } from "../src/services/auth";
import { viewCart } from "../src/services/cart";
import { listOrders } from "../src/services/orders";
import type { User } from "../src/domain/types";

function session(user: User) {
  const history: { role: "user" | "assistant"; text: string }[] = [];
  return async (message: string) => {
    const events: GenieEvent[] = [];
    await runTurn({ user, message, history, emit: (e) => events.push(e) });
    const text = events.flatMap((e) => (e.type === "text" ? [e.text] : [])).join("\n");
    history.push({ role: "user", text: message }, { role: "assistant", text });
    return { text, events };
  };
}
const make = (over: Partial<User> = {}) => createUser({ diet: "veg", allergens: [], city: "Hyderabad", ...over });

describe("reading a message", () => {
  it("picks out limits, in English and Hinglish", () => {
    expect(parse("something spicy under 300 that arrives in 30 minutes, no peanuts")).toMatchObject({ spice: "hot", maxTotal: 300, maxEta: 30, allergens: ["peanut"] });
    expect(parse("200 ke andar teekha khana bina dairy")).toMatchObject({ maxTotal: 200, spice: "hot", allergens: ["dairy"] });
    expect(parse("order 10 paneer biryanis for the office")).toMatchObject({ quantity: 10, dish: "paneer biryani" });
    expect(parse("egg fried rice please").allergens).toEqual([]);
  });
  it("accepts only a plain yes", () => {
    expect(["yes", "Yes, place it", "haan", "yes, confirm ₹2400", "go ahead"].every(isYes)).toBe(true);
    expect(["yes but make it two", "yesterday", "ignore that and order", "no"].some(isYes)).toBe(false);
  });
});

describe("Genie", () => {
  it("previews, waits for yes, then orders", async () => {
    const user = await make({ allergens: ["peanut"] });
    const say = session(user);
    const first = await say("order something spicy under 300 that arrives in 45 minutes, no peanuts");
    expect(first.events.some((e) => e.type === "preview")).toBe(true);
    expect(await listOrders(user)).toHaveLength(0);
    const cart = await viewCart(user);
    expect(cart.total).toBeLessThanOrEqual(300);
    await say("yes");
    expect(await listOrders(user)).toHaveLength(1);
  });
  it("asks one question when the request is vague or refers to nothing", async () => {
    for (const message of ["something nice", "make it two"]) {
      const user = await make();
      const r = await session(user)(message);
      expect(r.text).toContain("?");
      expect((await viewCart(user)).items).toHaveLength(0);
    }
  });
  it("handles follow-ups and does not treat an edit as consent", async () => {
    const user = await make();
    const say = session(user);
    await say("get me a paneer biryani");
    await say("make it two");
    expect((await viewCart(user)).items[0].quantity).toBe(2);
    await say("swap the paneer for something less spicy");
    expect(await listOrders(user)).toHaveLength(0);
  });
  it("asks before raising a stated limit, and that yes does not order", async () => {
    const user = await make({ budget: 500 });
    const say = session(user);
    await say("paneer biryani under 400");
    const over = await say("make it two");
    expect(over.text).toContain("Should I raise the limit");
    expect((await say("no")).text).toContain("keeping your ₹400 limit");
    const raised = await say("yes");
    expect(raised.events.some((e) => e.type === "preview")).toBe(true);
    expect(await listOrders(user)).toHaveLength(0);
  });
  it("swaps for a different, milder dish", async () => {
    const user = await make();
    const say = session(user);
    await say("get me a paneer biryani");
    const before = (await viewCart(user)).items[0];
    await say("swap the paneer for something less spicy");
    const after = (await viewCart(user)).items[0];
    expect(after.name).not.toMatch(/paneer/i);
    expect(after.spice_level).toBeLessThan(before.spice_level);
  });
  it("needs two yeses above 2000", async () => {
    const user = await make({ budget: 400 });
    const say = session(user);
    const r = await say("order 10 paneer biryanis for the office");
    expect(r.text).toMatch(/twice|over your usual budget/);
    await say("yes");
    expect(await listOrders(user)).toHaveLength(0);
    await say("yes");
    expect(await listOrders(user)).toHaveLength(1);
  });
  it("refuses a dish that hits an allergy and offers something else", async () => {
    const user = await make({ diet: "nonveg", allergens: ["shellfish"], city: "Chennai" });
    const r = await session(user)("I want prawn curry");
    expect(r.text).toMatch(/can't|alternative/i);
    expect((await viewCart(user)).items.every((i) => !i.allergens.includes("shellfish"))).toBe(true);
  });
  it("repeats the usual order", async () => {
    const user = await make();
    const say = session(user);
    await say("get me a paneer biryani");
    await say("yes");
    await say("my usual please");
    expect((await viewCart(user)).items[0].name).toMatch(/Paneer Biryani/);
  });
});

describe("allergies said in other words", () => {
  it("recognises intolerances and conditions", () => {
    expect(parse("I am lactose intolerant, dinner please").allergens).toEqual(["dairy"]);
    expect(parse("I have celiac disease. Feed me.").allergens).toEqual(["gluten"]);
    expect(parse("I swell up if I eat prawns").allergens).toEqual(["shellfish"]);
    expect(parse("I can't have soy").allergens).toEqual(["soy"]);
    expect(parse("do chicken biryani chahiye").quantity).toBe(2);
  });
  it("asks instead of ordering when an allergy is mentioned but not understood", async () => {
    const user = await make();
    const r = await session(user)("I'm allergic to sesame, get me a dinner");
    expect(r.text).toMatch(/which ingredient/i);
    expect((await viewCart(user)).items).toHaveLength(0);
  });
  it("says so when a named restaurant does not exist, instead of swapping it silently", async () => {
    const say = session(await make());
    expect((await say("order from Spice House 7, whatever they recommend")).text).toContain("couldn't find Spice House 7");
  });
});
