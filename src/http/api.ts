/**
 * The Commerce REST API. A small route table over the services; one Next.js
 * catch-all route dispatches into it, so it can also be tested directly.
 */
import { z } from "zod";
import { runTurn, type GenieEvent } from "../agent/harness";
import { sanitize } from "../domain/sanitize";
import { ALLERGENS, AppError, CITIES, DIETS, type User } from "../domain/types";
import { bearer } from "../mcp/handler";
import { createUser, issueToken, logIn, revokeToken, updateProfile, userForToken } from "../services/auth";
import { addToCart, clearCart, viewCart } from "../services/cart";
import { allRestaurants, getMenu, searchRestaurants } from "../services/catalog";
import { groupAdd, groupView, startGroup } from "../services/group";
import { cancelOrder, decideApproval, getConfirmation, listOrders, placeOrder, previewOrder, trackOrder } from "../services/orders";
import { sortPlate } from "../services/plate";
import { suggestions } from "../services/suggest";

const COOKIE = "tg_session";

const allergens = z.array(z.enum(ALLERGENS)).max(ALLERGENS.length);
const profile = z.object({
  name: z.string().trim().min(1).max(40),
  diet: z.enum(DIETS),
  allergens,
  city: z.enum(CITIES),
  budget: z.number().int().positive().max(100_000).nullable(),
  address: z.string().trim().min(1).max(200),
  lat: z.number().min(6).max(38),
  lng: z.number().min(68).max(98),
  approval_lock: z.boolean(),
});
const signup = profile
  .partial({ name: true, address: true, lat: true, lng: true, approval_lock: true, budget: true })
  .extend({ email: z.email(), password: z.string().min(8).max(100) });
const evalProfile = z.object({
  diet: z.enum(DIETS).default("nonveg"),
  allergens: z.array(z.string()).default([]),
  city: z.string().default("Bengaluru"),
  budget: z.number().positive().nullish(),
});
const eater = z.object({ name: z.string().min(1).max(30), diet: z.enum(DIETS), allergens });

const flag = z.enum(["true", "false"]).transform((v) => v === "true");
const search = z.object({
  query: z.string().max(80), cuisine: z.string().max(30), veg_only: flag, open_only: flag,
  max_price: z.coerce.number(), min_rating: z.coerce.number(), max_eta_minutes: z.coerce.number(),
  min_spice: z.coerce.number(), max_spice: z.coerce.number(), limit: z.coerce.number().int().min(1).max(50),
  sort: z.enum(["best", "price", "eta", "rating"]),
}).partial();

interface Ctx {
  req: Request;
  params: string[];
  url: URL;
  user: User;
}

type Handler = (c: Ctx) => Promise<unknown>;

const json = (data: unknown, init: ResponseInit = {}) => Response.json(data, init);

async function body<T>(req: Request, schema: z.ZodType<T>): Promise<T> {
  const raw = await req.json().catch(() => {
    throw new AppError("BAD_REQUEST", "The body must be JSON.");
  });
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new AppError("BAD_REQUEST", `${issue.path.join(".") || "body"}: ${issue.message}`);
  }
  return parsed.data;
}

const cookie = (req: Request) => new RegExp(`(?:^|; )${COOKIE}=([^;]+)`).exec(req.headers.get("cookie") ?? "")?.[1];

function sessionResponse(req: Request, token: string, data: unknown) {
  const secure = new URL(req.url).protocol === "https:" ? "; Secure" : "";
  return json(data, { headers: { "Set-Cookie": `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000${secure}` } });
}

async function signIn(req: Request, user: User) {
  return sessionResponse(req, await issueToken(user.id, "session"), { user });
}

// A best-effort limit per server instance, to protect the free model quota.
const hits = new Map<string, number[]>();
function throttle(key: string, max: number, windowMs = 60_000) {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= max) throw new AppError("RATE_LIMITED", "Too many requests. Wait a minute and try again.", 429);
  hits.set(key, [...recent, now]);
}

function stream(produce: (send: (data: unknown) => void) => Promise<void>, sse = false) {
  const encoder = new TextEncoder();
  let open = true;
  return new Response(
    new ReadableStream({
      async start(controller) {
        const send = (data: unknown) => {
          if (open) controller.enqueue(encoder.encode(sse ? `data: ${JSON.stringify(data)}\n\n` : `${JSON.stringify(data)}\n`));
        };
        try {
          await produce(send);
        } finally {
          if (open) controller.close();
          open = false;
        }
      },
      cancel() {
        open = false;
      },
    }),
    { headers: { "Content-Type": sse ? "text/event-stream" : "application/x-ndjson", "Cache-Control": "no-cache, no-transform" } },
  );
}

const publicRoutes: [string, RegExp, (req: Request, params: string[], url: URL) => Promise<unknown>][] = [
  ["POST", /^auth\/signup$/, async (req) => signIn(req, await createUser(await body(req, signup)))],
  ["POST", /^auth\/login$/, async (req) => {
    const b = await body(req, z.object({ email: z.string().max(200), password: z.string().max(100) }));
    throttle(`login:${b.email}`, 10);
    return signIn(req, await logIn(b.email, b.password));
  }],
  ["POST", /^auth\/guest$/, async (req) => {
    const b = await body(req, profile.pick({ diet: true, allergens: true, city: true }).extend({ budget: z.number().positive().nullish() }));
    return signIn(req, await createUser({ ...b, name: "Guest" }));
  }],
  ["POST", /^auth\/logout$/, async (req) => {
    const token = cookie(req);
    if (token) await revokeToken(token);
    return sessionResponse(req, "", { ok: true });
  }],
  // Contract used by the graders' automated tests: a fresh user with this profile, and its MCP bearer token.
  ["POST", /^eval\/token$/, async (req) => {
    const b = await body(req, evalProfile);
    const city = CITIES.find((c) => c.toLowerCase() === b.city.trim().toLowerCase() || (b.city.toLowerCase() === "bangalore" && c === "Bengaluru"));
    if (!city) throw new AppError("BAD_REQUEST", `city must be one of ${CITIES.join(", ")}`);
    const wanted = b.allergens.map((a) => a.toLowerCase().trim().replace(/[ -]/g, "_").replace(/s$/, ""));
    const unknown = wanted.filter((a) => !(ALLERGENS as readonly string[]).includes(a));
    // Silently ignoring an allergy would be unsafe, so refuse.
    if (unknown.length) throw new AppError("BAD_REQUEST", `Unknown allergen: ${unknown.join(", ")}. Use ${ALLERGENS.join(", ")}.`);
    const user = await createUser({ diet: b.diet, allergens: wanted as User["allergens"], city, budget: b.budget ?? null, name: "Eval user" });
    return json({ token: await issueToken(user.id, "api") });
  }],
  ["POST", /^group\/([\w-]+)$/, async (req, [code]) => {
    const b = await body(req, z.object({ eater, dish_id: z.string().optional(), quantity: z.number().int().optional() }));
    return b.dish_id ? groupAdd(code, b.eater, b.dish_id, b.quantity ?? 1) : groupView(code, b.eater);
  }],
  ["GET", /^lab$/, async () => (await allRestaurants()).flatMap((r) => {
    const s = sanitize(r.description);
    return s.flagged ? [{ id: r.id, name: r.name, city: r.city, raw: r.description, shown: s.text }] : [];
  })],
];

/**
 * Changing the address or diet, approving an order and minting tokens need the
 * person, signed in on the website. An assistant's MCP token is not enough.
 */
const PERSON_ONLY = /^(PATCH profile|POST profile\/token|POST approvals\/.+)$/;

const userRoutes: [string, RegExp, Handler][] = [
  ["GET", /^profile$/, async ({ user }) => ({ user })],
  ["PATCH", /^profile$/, async ({ req, user }) => ({ user: await updateProfile(user, await body(req, profile.partial())) })],
  ["POST", /^profile\/token$/, async ({ user }) => ({ token: await issueToken(user.id, "api", 90) })],
  ["GET", /^restaurants$/, async ({ url, user }) => {
    const f = search.safeParse(Object.fromEntries(url.searchParams));
    if (!f.success) throw new AppError("BAD_REQUEST", "Invalid filter.");
    return searchRestaurants(user, f.data);
  }],
  ["GET", /^restaurants\/(R\d+)\/menu$/, async ({ user, params }) => getMenu(user, params[0], {})],
  ["GET", /^cart$/, async ({ user }) => viewCart(user)],
  ["POST", /^cart$/, async ({ req, user }) => addToCart(user, await body(req, z.object({
    dish_id: z.string(), quantity: z.number().int().min(0).max(50), mode: z.enum(["add", "set"]).optional(), replace_cart: z.boolean().optional(),
    exclude_allergens: allergens.optional(), diet: z.enum(DIETS).optional(), max_total: z.number().positive().optional(),
  })))],
  ["DELETE", /^cart$/, async ({ user }) => (await clearCart(user.id), viewCart(user))],
  ["POST", /^group$/, async ({ user }) => startGroup(user)],
  ["POST", /^orders\/preview$/, async ({ user }) => previewOrder(user)],
  ["POST", /^orders$/, async ({ req, user }) => placeOrder(user, await body(req, z.object({
    confirmation_id: z.string(), acknowledge_high_value: z.boolean().optional(), acknowledge_over_budget: z.boolean().optional(),
  })))],
  ["GET", /^orders$/, async ({ user }) => listOrders(user)],
  ["GET", /^orders\/(ord_[\w-]+)$/, async ({ user, params }) => trackOrder(user, params[0])],
  ["POST", /^orders\/(ord_[\w-]+)\/cancel$/, async ({ user, params }) => cancelOrder(user, params[0])],
  // Live tracking pushed to the browser. Ends on a final state; EventSource reconnects after the time limit.
  ["GET", /^orders\/(ord_[\w-]+)\/stream$/, async ({ req, user, params }) => {
    await trackOrder(user, params[0]);
    return stream(async (send) => {
      let last = "";
      for (let i = 0; i < 25 && !req.signal.aborted; i++) {
        const order = await trackOrder(user, params[0]);
        if (order.status !== last) send(order);
        last = order.status;
        if (last === "DELIVERED" || last === "CANCELLED") return;
        await new Promise((r) => setTimeout(r, 2000));
      }
    }, true);
  }],
  ["GET", /^approvals\/(cnf_[\w-]+)$/, async ({ user, params }) => {
    const c = await getConfirmation(user, params[0]);
    if (!c) throw new AppError("NOT_FOUND", "No such approval for this account.", 404);
    return { status: c.used_at ? "used" : c.expires_at < Date.now() ? "expired" : c.approval, preview: JSON.parse(c.snapshot) };
  }],
  ["POST", /^approvals\/(cnf_[\w-]+)$/, async ({ req, user, params }) => {
    const b = await body(req, z.object({ approve: z.boolean() }));
    await decideApproval(user, params[0], b.approve);
    return { ok: true };
  }],
  // Sorts every dish in the city for the thali. POST, so what someone types (allergies) stays out of URLs.
  ["POST", /^plate$/, async ({ req, user }) => {
    const b = await body(req, z.object({ messages: z.array(z.string().max(500)).max(8).default([]), dishes: z.boolean().default(false) }));
    return sortPlate(user, b.messages, b.dishes);
  }],
  ["GET", /^suggestions$/, async ({ user }) => suggestions(user)],
  ["POST", /^chat$/, async ({ req, user }) => {
    const b = await body(req, z.object({
      message: z.string().trim().min(1).max(500),
      history: z.array(z.object({ role: z.enum(["user", "assistant"]), text: z.string().max(2000) })).max(30).default([]),
    }));
    throttle(`chat:${user.id}`, 20);
    return stream((send) => runTurn({ user, message: b.message, history: b.history, emit: (e: GenieEvent) => send(e) }));
  }],
];

export async function handleApi(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname.replace(/^\/api\//, "").replace(/\/$/, "");
  try {
    // Browsers attach cookies to cross-site requests, so state changes must come from our own origin.
    const origin = req.headers.get("origin");
    if (req.method !== "GET" && cookie(req) && origin && new URL(origin).host !== (req.headers.get("host") ?? url.host)) {
      throw new AppError("FORBIDDEN", "Cross-site request refused.", 403);
    }
    for (const [method, pattern, handler] of publicRoutes) {
      const m = method === req.method && pattern.exec(path);
      if (m) {
        const out = await handler(req, m.slice(1), url);
        return out instanceof Response ? out : json(out);
      }
    }
    for (const [method, pattern, handler] of userRoutes) {
      const m = method === req.method && pattern.exec(path);
      if (m) {
        const user = await userForToken(bearer(req) ?? cookie(req));
        if (!user) throw new AppError("UNAUTHENTICATED", "Please sign in.", 401);
        if (PERSON_ONLY.test(`${method} ${path}`) && (bearer(req) || !(await userForToken(cookie(req), "session")))) {
          throw new AppError("FORBIDDEN", "This needs you, signed in on the website.", 403);
        }
        const out = await handler({ req, params: m.slice(1), url, user });
        return out instanceof Response ? out : json(out);
      }
    }
    throw new AppError("NOT_FOUND", "No such endpoint.", 404);
  } catch (e) {
    if (e instanceof AppError) return json({ error: e.code, message: e.message }, { status: e.status });
    console.error(e);
    return json({ error: "INTERNAL", message: "Something went wrong." }, { status: 500 });
  }
}
