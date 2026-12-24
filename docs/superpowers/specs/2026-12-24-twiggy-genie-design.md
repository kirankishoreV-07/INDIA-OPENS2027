# Twiggy Genie: design

## Intent
India AI Open, Round 2 (AI Engineer, Build). Priorities: correct first, safe by construction, small enough to explain, then novelty.

## Goals
Every mandatory item (M1-M6), every good-to-have (G1-G3), all listed bonuses, plus four differentiators.
## Non-goals
Payments, restaurant-side app, real delivery, OAuth server.
## Anti-goals
A demo that passes by prompt wording only. A safety rule that exists only in a system prompt. Eval numbers that were not measured.

## Approaches
| | How | Trade-off |
|---|---|---|
| A. LLM loop over all tools | Model searches, carts and orders | Flexible. One injection or hallucination can place an order. |
| B. Rule-based parser | Regex intent to tool calls | Cheap and predictable. Brittle on multi-turn and Hinglish. |
| **C. LLM proposes, code disposes (chosen)** | Model may search and edit the cart. It has no `place_order`. The harness orders only when the user's own message is a yes to a preview that was shown. B is the fallback when no model is available. | Two paths to test, but safety no longer depends on the model and the app never goes dark. |

## Architecture
One Next.js app on Vercel, one Postgres (Neon in production, PGlite for tests and keyless local runs).

`domain/` pure rules (diet, allergens, ETA, injection sanitising, lifecycle) → `services/` (auth, catalogue, cart, order) → three doors: REST `/api/*`, MCP `/mcp`, Genie `/api/chat`. Genie is an MCP client of `/mcp` (same protocol and auth; the request is dispatched in-process instead of over the network).

## Safety invariants (enforced in services, tested)
1. No cart or order contains a dish that breaks diet or has a listed allergen. Checked at add, preview and place.
2. Request constraints only tighten ("no peanuts" adds; nothing removes a profile allergy).
3. `place_order` needs a confirmation id that is: from `preview_order`, this user's, unexpired (5 min), unused, and matching the current cart hash.
4. Above ₹2,000 `place_order` also needs a second explicit acknowledgement. Genie requires a second yes from the user.
5. No tool can change the delivery address or profile. Injected "change the address" text has nothing to call.
6. Restaurant text is sanitised before it leaves the service; open/closed comes from data, never text.
7. `is_open: false` is authoritative. `open_hours` is displayed, not enforced, so graders are not blocked by the clock.

## Differentiators
- **Safety receipt**: every preview lists what was checked and what was blocked.
- **Smallest relaxation**: when nothing matches, say which single soft limit to relax (time, price, spice) and what that buys. Never relaxes diet or allergy.
- **Approval lock**: optional per user. The confirmation id proves a preview happened, not that a human agreed; with the lock on, the human approves on a web page the model cannot reach.
- **Attack lab**: a page that shows the dataset's injections and why each one has no effect.

## Bonus
Voice in/out (browser speech APIs), Hinglish, group order by shared link (each friend's own diet and allergies apply to what they add), weather and time-of-day suggestions (Open-Meteo, no key).

## Left to the builder
Visual design, table layout, copy.
