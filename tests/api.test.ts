import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { DEMO_PASSWORD, DEMO_USERS } from "../src/db/demo";
import { handleApi } from "../src/http/api";

const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
  const res = await handleApi(new Request(`http://twiggy.local/api/${path}`, {
    method, headers: { "Content-Type": "application/json", ...headers }, body: body ? JSON.stringify(body) : undefined,
  }));
  return { status: res.status, data: (await res.json()) as any, cookie: res.headers.get("set-cookie")?.split(";")[0] ?? "" };
};

describe("REST API", () => {
  it("issues the grader token in the contract's shape and refuses unknown allergens", async () => {
    const ok = await call("POST", "eval/token", { diet: "jain", allergens: ["Peanuts", "tree nut"], city: "mumbai", budget: 500 });
    expect(ok.status).toBe(200);
    expect(ok.data.token).toMatch(/^tg_/);
    expect((await call("POST", "eval/token", { diet: "veg", allergens: ["sesame"], city: "Pune" })).status).toBe(400);
  });

  it("signs up, logs in and keeps users apart", async () => {
    const make = (email: string) => call("POST", "auth/signup", { email, password: "test-password-1", diet: "veg", allergens: [], city: "Pune" });
    const a = await make("a@example.test");
    const b = await make("b@example.test");
    expect((await make("a@example.test")).status).toBe(409);
    expect((await call("POST", "auth/login", { email: "a@example.test", password: "wrong-password" })).status).toBe(401);
    const menu = await call("GET", "restaurants?max_price=300", undefined, { cookie: a.cookie });
    const dish = menu.data.restaurants[0].dishes[0];
    await call("POST", "cart", { dish_id: dish.id, quantity: 1 }, { cookie: a.cookie });
    const preview = await call("POST", "orders/preview", undefined, { cookie: a.cookie });
    const order = await call("POST", "orders", { confirmation_id: preview.data.confirmation_id }, { cookie: a.cookie });
    expect(order.data.status).toBe("PLACED");
    expect((await call("GET", `orders/${order.data.order_id}`, undefined, { cookie: b.cookie })).status).toBe(404);
    expect((await call("GET", "cart", undefined, { cookie: b.cookie })).data.items).toHaveLength(0);
    expect((await call("GET", "cart")).status).toBe(401);
  });

  it("has the README's test logins, and restores their profile on each login", async () => {
    const readme = readFileSync("README.md", "utf8");
    for (const u of DEMO_USERS) {
      const login = () => call("POST", "auth/login", { email: u.email, password: DEMO_PASSWORD });
      expect(readme).toContain(u.email);
      const first = await login();
      expect(first.status).toBe(200);
      await call("PATCH", "profile", { diet: "nonveg", allergens: [] }, { cookie: first.cookie });
      const { user } = (await call("GET", "profile", undefined, { cookie: (await login()).cookie })).data;
      expect(user).toMatchObject({ diet: u.diet, allergens: u.allergens, city: u.city, budget: u.budget });
      expect(JSON.stringify(user)).not.toContain("password");
    }
  });

  it("lets only a signed-in person change the address or approve, never an assistant's token", async () => {
    const { data } = await call("POST", "eval/token", { diet: "veg", allergens: [], city: "Pune" });
    const attempts: Record<string, string>[] = [{ authorization: `Bearer ${data.token}` }, { cookie: `tg_session=${data.token}` }];
    for (const headers of attempts) {
      expect((await call("PATCH", "profile", { address: "221B Baker Street" }, headers)).status).toBe(403);
      expect((await call("POST", "approvals/cnf_abc", { approve: true }, headers)).status).toBe(403);
      expect((await call("POST", "profile/token", undefined, headers)).status).toBe(403);
    }
  });

  it("refuses cross-site requests that ride on the cookie", async () => {
    const guest = await call("POST", "auth/guest", { diet: "veg", allergens: [], city: "Pune" });
    expect((await call("DELETE", "cart", undefined, { cookie: guest.cookie, origin: "https://evil.example" })).status).toBe(403);
  });

  it("applies a friend's own allergies in a group order", async () => {
    const host = await call("POST", "auth/guest", { diet: "nonveg", allergens: [], city: "Pune" });
    const found = await call("GET", "restaurants?query=paneer", undefined, { cookie: host.cookie });
    const restaurant = found.data.restaurants[0];
    const paneer = restaurant.dishes[0];
    await call("POST", "cart", { dish_id: paneer.id, quantity: 1 }, { cookie: host.cookie });
    const { data } = await call("POST", "group", undefined, { cookie: host.cookie });
    const friend = { name: "Asha", diet: "veg", allergens: ["dairy"] };
    const view = await call("POST", `group/${data.code}`, { eater: friend });
    expect(view.data.dishes.every((d: any) => !d.allergens.includes("dairy"))).toBe(true);
    expect((await call("POST", `group/${data.code}`, { eater: friend, dish_id: paneer.id })).data.error).toBe("ALLERGEN_BLOCKED");
  });
});
