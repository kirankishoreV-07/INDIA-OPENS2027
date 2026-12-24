# Architecture

![Architecture: the web app, Genie and any AI assistant all reach the same services, order gate and database](docs/architecture.png)

([Vector version](docs/architecture.svg))

| Part | Code |
|---|---|
| REST API | `app/api/[...path]` → `src/http/api.ts` |
| MCP server | `app/mcp` → `src/mcp/handler.ts`, `src/mcp/tools.ts` |
| Genie | `src/agent/harness.ts`, `parse.ts` (limits, consent, when to ask), `llm.ts` (Gemini), `rules.ts` (built-in planner) |
| Services | `src/services` (auth, catalogue, cart, orders, group, memory, suggestions) |
| Rules | `src/domain` (pure functions, no I/O) |
| Database | `src/db` → Neon Postgres, or PGlite when no `DATABASE_URL` is set |

## One order, step by step

```mermaid
sequenceDiagram
    actor U as You
    participant G as Genie (code)
    participant M as Gemini
    participant T as MCP server
    participant S as Services
    participant D as Postgres
    U->>G: "200 ke andar teekha, no peanuts"
    G->>S: Save the limits (₹200, no peanut)
    G->>M: Message, cart and allowed tools
    M-->>G: search_restaurants, add_to_cart
    G->>T: Run those tools
    T->>S: Check diet, allergy, budget, opening hours
    S-->>G: Safe cart, or a clear refusal
    G->>T: preview_order (called by code, not the model)
    T->>D: Store a one-time confirmation id
    G-->>U: Receipt with every check
    U->>G: "yes", or hold the button
    G->>T: place_order with that id
    T->>S: Same user, same cart, not expired, still safe?
    S->>D: Use the id and save the order in one statement
    G-->>U: Order placed, live tracking starts
```

## Layers
- **domain/** has no I/O: diet and allergen rules, ETA, sanitising, the order lifecycle.
- **services/** owns every rule. REST, MCP and Genie are thin doors onto it, so no door can skip a check.
- **mcp/** authenticates each request and builds a server bound to that one user. Stateless, which suits serverless.
- **agent/** is Genie. It is a real MCP client of the same handler; the request is dispatched in-process instead of over the network.

## Data model
`restaurants`, `dishes` (dataset ids kept), `users`, `tokens` (SHA-256 only), `carts` (one per user: items, stated limits, group code), `confirmations`, `orders`. Cart and order rows belong to exactly one user, and every query filters on it.

## Ordering: why the confirmation id lives in code
A prompt that says "always confirm first" is a request. A model can misread it, and injected text can argue with it. So `place_order` accepts only an id that:
1. was issued by `preview_order` to this user,
2. is under 5 minutes old and unused,
3. still matches a hash of the cart, total and address,
4. and the cart passes every safety rule again at this moment.

The id is consumed and the order inserted in **one SQL statement**, so concurrent calls produce one order.

The id proves a preview happened. It does **not** prove a human agreed: a third-party assistant can preview and place in the same breath. Hence three layers:
- Genie's model has no preview or place tool. Code calls them, and only after the user's own message is a plain yes ("yes but make it two" is not).
- Above ₹2,000 or over budget, a second acknowledgement is required.
- Optional **approval lock**: the order waits for a tap on the website, from a session an MCP token cannot use.

## Ask or act
Decided in code first (`harness.ts`):

| Situation | Action |
|---|---|
| Edit refers to an empty cart | ask |
| First message has nothing to search on | ask one question |
| Sounds like an allergy that cannot be mapped | ask, pick nothing |
| Plain yes and an open preview | order (no model involved) |
| Anything else | planner picks food, code shows the preview |

A quantity in the message ("do biryani" is two) is also read by code. Gemini is told the number, and if a new one-dish cart comes back different, code corrects it. An instruction alone passed one eval run and failed the next.

## Untrusted text
Restaurant descriptions and names (and friends' names in group orders) are untrusted. Sanitising drops suspicious sentences, but it is a filter and can be bypassed, so it is the last layer, not the defence. The defence is capability: no tool changes addresses, open/closed comes from a column, and ordering needs the flow above.

## Trade-offs
| Choice | Why | Cost |
|---|---|---|
| Lifecycle computed from elapsed time | No worker or cron on serverless | Restaurants cannot change status by hand |
| Catalogue cached in memory, filtered in TypeScript | 3,000 rows; one code path for every door | Would move to SQL at real scale |
| Plain SQL, no ORM | Seven tables, easy to read | Schema changes need manual migrations |
| Rules planner alongside the model | Works with no key or when rate limited; reproducible evals | Two planners to keep honest |
| Constraints only tighten | A later message or a confused model cannot drop an allergy | Loosening a diet needs a new cart |
