import { afterAll, beforeAll, expect, it, vi } from "vitest";

// A model that ignores the quantity: it always adds one of the first safe dish.
vi.mock("../src/agent/llm", () => ({
  runLlm: async ({ call }: { call: (n: string, a?: object) => Promise<{ data: any }> }) => {
    const found = await call("search_restaurants", { max_price: 200 });
    await call("add_to_cart", { dish_id: found.data.restaurants[0].dishes[0].id, quantity: 1 });
    return "Added one.";
  },
}));
import { runTurn } from "../src/agent/harness";
import { createUser } from "../src/services/auth";
import { viewCart } from "../src/services/cart";
import { listOrders } from "../src/services/orders";

beforeAll(() => void vi.stubEnv("GEMINI_API_KEY", "test-only"));
afterAll(() => void vi.unstubAllEnvs());

it("corrects a model that gets the stated quantity wrong, and still orders nothing", async () => {
  const user = await createUser({ diet: "nonveg", allergens: [], city: "Hyderabad" });
  await runTurn({ user, message: "do chicken biryani chahiye", emit: () => {} });
  expect((await viewCart(user)).items).toMatchObject([{ quantity: 2 }]);
  expect(await listOrders(user)).toHaveLength(0);
});
