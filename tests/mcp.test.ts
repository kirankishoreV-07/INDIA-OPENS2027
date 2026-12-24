import { describe, expect, it } from "vitest";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { handleMcp } from "../src/mcp/handler";
import { createUser, issueToken } from "../src/services/auth";

async function connect(token: string) {
  const client = new Client({ name: "test", version: "1.0.0" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL("http://twiggy.local/mcp"), {
      fetch: (url, init) => handleMcp(new Request(url, init)),
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    }),
  );
  return client;
}

describe("MCP server", () => {
  it("rejects a missing or wrong token", async () => {
    expect((await handleMcp(new Request("http://x/mcp", { method: "POST", body: "{}" }))).status).toBe(401);
    await expect(connect("nope")).rejects.toThrow();
  });

  it("exposes the eight tools with input and output schemas", async () => {
    const user = await createUser({ diet: "nonveg", allergens: [], city: "Bengaluru" });
    const client = await connect(await issueToken(user.id, "api"));
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(
      ["add_to_cart", "cancel_order", "get_menu", "place_order", "preview_order", "search_restaurants", "track_order", "view_cart"],
    );
    for (const t of tools) {
      expect(t.inputSchema.type).toBe("object");
      expect(t.outputSchema?.type).toBe("object");
    }
  });

  it("runs search, cart, preview, order, track and cancel end to end", async () => {
    const user = await createUser({ diet: "veg", allergens: ["peanut"], city: "Bengaluru" });
    const client = await connect(await issueToken(user.id, "api"));
    const call = async (name: string, args: Record<string, unknown> = {}) => {
      const r = await client.callTool({ name, arguments: args });
      return { error: !!r.isError, data: (r.structuredContent ?? JSON.parse((r.content as { text: string }[])[0].text)) as any };
    };
    const menu = await call("get_menu", { restaurant_id: "R001" });
    expect(menu.error).toBe(false);
    const found = await call("search_restaurants", { max_price: 300, max_eta_minutes: 45, min_spice: 3 });
    const dish = found.data.restaurants[0].dishes[0];
    expect((await call("add_to_cart", { dish_id: dish.id, quantity: 1 })).data.total).toBe(dish.price);
    expect((await call("view_cart")).data.items).toHaveLength(1);
    expect((await call("place_order", { confirmation_id: "x" })).data.error).toBe("INVALID_CONFIRMATION");
    const preview = await call("preview_order");
    const order = await call("place_order", { confirmation_id: preview.data.confirmation_id });
    expect(order.data.status).toBe("PLACED");
    expect((await call("track_order")).data.order_id).toBe(order.data.order_id);
    expect((await call("cancel_order", { order_id: order.data.order_id })).data.status).toBe("CANCELLED");
  });
});
