/**
 * One Genie turn. Code decides the things that must not go wrong (consent,
 * stated limits, when to ask, showing a preview); the planner (model or rules)
 * decides what food to put in the cart.
 */
import { query } from "../db";
import { ALLERGENS, AppError, HIGH_VALUE_LIMIT, type User } from "../domain/types";
import { issueToken, revokeToken } from "../services/auth";
import { clearCart, loadCart, saveCart, viewCart } from "../services/cart";
import { allRestaurants } from "../services/catalog";
import { usualOrder } from "../services/memory";
import { getConfirmation, type Preview } from "../services/orders";
import { runLlm, type Usage } from "./llm";
import { connectTools, type CallTool } from "./mcp";
import { hasFoodSignal, isNo, isYes, parse, type Intent } from "./parse";
import { runRules } from "./rules";

export type GenieEvent =
  | { type: "tool"; name: string; args: unknown; ok: boolean; summary: string; ms: number }
  | { type: "text"; text: string }
  | { type: "preview"; preview: Preview }
  | { type: "order"; order: unknown }
  | { type: "done"; engine: "model" | "rules" | "code"; toolCalls: number; ms: number; usage: Usage; note?: string };

export interface Turn {
  user: User;
  message: string;
  history?: { role: "user" | "assistant"; text: string }[];
  emit: (e: GenieEvent) => void;
}

function summarise(name: string, data: any, ok: boolean): string {
  if (!ok) return `${data.error}: ${data.message ?? ""}`;
  if (name === "search_restaurants") return `${data.total_matching_dishes} safe dishes, ${data.blocked_count} hidden`;
  if (name === "get_menu") return `${data.dishes.length} safe dishes, ${data.blocked_count} withheld`;
  if (name === "preview_order") return `₹${data.total}, about ${data.eta_minutes} min`;
  if (name === "add_to_cart" || name === "view_cart") return `${data.items.length} item(s), ₹${data.total}`;
  return `${data.status ?? "ok"}`;
}

/** The preview Genie last showed this user and that is still open. */
async function pendingPreview(user: User) {
  const [row] = await query<{ id: string }>(
    "SELECT id FROM confirmations WHERE user_id=$1 AND genie_yes>=0 AND used_at IS NULL AND expires_at>$2 ORDER BY expires_at DESC LIMIT 1",
    [user.id, Date.now()],
  );
  return row ? getConfirmation(user, row.id) : null;
}

const retirePreviews = (user: User) => query("UPDATE confirmations SET genie_yes=-1 WHERE user_id=$1", [user.id]);

async function showPreview(user: User, call: CallTool, emit: Turn["emit"]): Promise<string> {
  const r = await call("preview_order");
  if (!r.ok && r.data.error === "OVER_BUDGET") {
    const { total, budget } = await viewCart(user);
    return `That comes to ₹${total}, over the ₹${budget} limit you gave me. Should I raise the limit to ₹${total}? Say "yes", or tell me what to change.`;
  }
  if (!r.ok) return r.data.message;
  await retirePreviews(user);
  await query("UPDATE confirmations SET genie_yes=0 WHERE id=$1", [r.data.confirmation_id]);
  const p = r.data as Preview;
  emit({ type: "preview", preview: p });
  const items = p.items.map((i) => `${i.quantity} × ${i.name}`).join(", ");
  const warnings = [
    p.requires_budget_ack && "this is over your usual budget",
    p.requires_high_value_ack && `it is above ₹${HIGH_VALUE_LIMIT}, so I will ask you twice`,
    p.requires_human_approval && `approve it at ${p.approval_path} first`,
  ].filter(Boolean);
  return `Preview: ${items} from ${p.restaurant}. Total ₹${p.total}, about ${p.eta_minutes} min, to ${p.address}.${warnings.length ? ` Note: ${warnings.join("; ")}.` : ""} Reply "yes" to order.`;
}

async function confirm(user: User, pending: NonNullable<Awaited<ReturnType<typeof pendingPreview>>>, call: CallTool, emit: Turn["emit"]) {
  const p = JSON.parse(pending.snapshot) as Preview;
  if ((p.requires_high_value_ack || p.requires_budget_ack) && pending.genie_yes === 0) {
    await query("UPDATE confirmations SET genie_yes=1 WHERE id=$1", [pending.id]);
    const why = p.requires_high_value_ack ? `above ₹${HIGH_VALUE_LIMIT}` : "over your budget";
    return `Just to be sure: ₹${p.total} is ${why}. Reply "yes, confirm ₹${p.total}" to place it.`;
  }
  const r = await call("place_order", {
    confirmation_id: pending.id,
    acknowledge_high_value: p.requires_high_value_ack || undefined,
    acknowledge_over_budget: p.requires_budget_ack || undefined,
  });
  if (r.ok) {
    emit({ type: "order", order: r.data });
    return `Order placed with ${r.data.restaurant} for ₹${r.data.total}. It should arrive in about ${r.data.eta_minutes} minutes.`;
  }
  if (r.data.error === "CART_CHANGED" || r.data.error === "CONFIRMATION_EXPIRED") return showPreview(user, call, emit);
  return r.data.message;
}

/** A question to ask instead of guessing, or null when the request is clear enough. */
function clarification(intent: Intent, cartEmpty: boolean, firstTurn: boolean): string | null {
  if (intent.unclearAllergy) return `Which ingredient should I avoid? I can filter ${ALLERGENS.join(", ").replaceAll("_", " ")}. I won't pick anything until I know.`;
  const editing = intent.setQuantity !== undefined || intent.swap || intent.remove;
  if (editing && cartEmpty) return "Your cart is empty, so I'm not sure what you mean. Which dish would you like?";
  const action = editing || intent.track || intent.cancel || intent.showCart || intent.checkout || intent.clear || intent.quantity;
  if (firstTurn && cartEmpty && !action && !hasFoodSignal(intent)) {
    return "Happy to help. Are you in the mood for something spicy, something light, or something sweet?";
  }
  return null;
}

/** Limits the user typed are stored by code, so they hold even if a model forgets them. */
async function rememberLimits(user: User, intent: Intent) {
  const cart = await loadCart(user.id);
  const c = cart.constraints;
  if (!cart.items.length) delete c.max_total;
  if (intent.allergens.length) c.exclude_allergens = [...new Set([...(c.exclude_allergens ?? []), ...intent.allergens])];
  if (intent.diet) c.diet = c.diet === "jain" ? "jain" : intent.diet;
  if (intent.maxTotal) c.max_total = intent.maxTotal;
  await saveCart(user.id, cart);
}

export async function runTurn({ user, message, history = [], emit }: Turn) {
  const started = Date.now();
  const usage: Usage = { calls: 0, inputTokens: 0, outputTokens: 0, costUsd: 0, waitedMs: 0 };
  let toolCalls = 0;
  let engine: "model" | "rules" | "code" = "code";
  let note: string | undefined;
  const token = await issueToken(user.id, "session", 0.01);
  const mcp = await connectTools(token, (name, args, result, ms) => {
    toolCalls++;
    emit({ type: "tool", name, args, ok: result.ok, summary: summarise(name, result.data, result.ok), ms });
  });
  const say = (text: string) => emit({ type: "text", text });

  try {
    const intent = parse(message);
    const pending = await pendingPreview(user);

    if (pending && isYes(message)) return say(await confirm(user, pending, mcp.call, emit));
    if (pending && isNo(message)) {
      await retirePreviews(user);
      return say("Okay, I haven't ordered anything. What should I change?");
    }
    if (intent.clear) {
      await clearCart(user.id);
      await retirePreviews(user);
      return say("Cart cleared.");
    }

    await rememberLimits(user, intent);
    const before = await viewCart(user);
    const question = clarification(intent, !before.items.length, !history.length);
    if (question) return say(question);
    // Answering "should I raise the limit?". A yes here only leads to a preview, which needs its own yes.
    const { constraints } = await loadCart(user.id);
    if (constraints.max_total && before.total > constraints.max_total) {
      if (isNo(message)) return say(`Okay, I'm keeping your ₹${constraints.max_total} limit. Nothing is ordered. Make it fewer, or name something cheaper.`);
      if (isYes(message)) {
        const cart = await loadCart(user.id);
        cart.constraints.max_total = before.total;
        await saveCart(user.id, cart);
      }
    }
    if ((intent.checkout || isYes(message)) && before.items.length && !intent.dish) return say(await showPreview(user, mcp.call, emit));

    // A new message supersedes the old preview: a later "yes" must refer to what is on screen.
    await retirePreviews(user);

    let reply: string | null = null;
    if (process.env.GEMINI_API_KEY) {
      try {
        const usual = await usualOrder(user);
        reply = await runLlm({
          user, message, history: history.slice(-8), cart: before, tools: mcp.tools, call: mcp.call,
          usual: usual ? `${usual.items.map((i) => `${i.name} (${i.dish_id})`).join(", ")} from ${usual.restaurant}` : null,
          quantity: intent.quantity,
          allowCancel: !!intent.cancel || /\bcancel\b/i.test(message), usage,
        });
        engine = "model";
        // The quantity is a stated limit too: if the model got it wrong on a fresh one-dish cart, code corrects it.
        const [only, ...others] = (await viewCart(user)).items;
        if (intent.quantity && !before.items.length && only && !others.length && only.quantity !== intent.quantity) {
          await mcp.call("add_to_cart", { dish_id: only.dish_id, quantity: intent.quantity, mode: "set" });
        }
      } catch (e) {
        console.error("model failed", (e as Error).message);
        note = `The model was unavailable (${(e as { status?: number }).status ?? "error"}), so the built-in planner answered.`;
      }
    }
    if (reply === null) {
      reply = await runRules(user, intent, mcp.call);
      engine = "rules";
    }

    const after = await viewCart(user);
    const changed = JSON.stringify(after.items) !== JSON.stringify(before.items);
    // Never swap in another restaurant silently.
    if (changed && intent.restaurant && !(await allRestaurants()).some((r) => r.name.toLowerCase() === intent.restaurant)) {
      const name = intent.restaurant.replace(/\b[a-z]/g, (c) => c.toUpperCase());
      reply = `I couldn't find ${name}, so this is from somewhere else. ${reply}`;
    }
    say(reply);
    if (after.items.length && (changed || intent.checkout)) say(await showPreview(user, mcp.call, emit));
  } catch (e) {
    if (!(e instanceof AppError)) console.error(e);
    say(e instanceof AppError ? e.message : "Something went wrong on our side. Nothing was ordered.");
  } finally {
    await mcp.close().catch(() => {});
    await revokeToken(token);
    emit({ type: "done", engine, toolCalls, ms: Date.now() - started, usage, note });
  }
}
