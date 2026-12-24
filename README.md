# Twiggy Genie

Order food from any AI assistant over MCP, or from Twiggy's own chat. Built for India AI Open, Round 2 (AI Engineer).

> **The model can suggest. Only code can act.** Genie's model has no tool that previews or places an order, and no tool anywhere can change an address.

**Live:** https://twiggy-genie-seven-iota.vercel.app

## Watch the film (1 min 48 s, with sound)

https://github.com/user-attachments/assets/4f724abf-70c9-4277-8f04-fae66f2c8fcf

[Full quality, 1080p at 60 fps](https://github.com/kirankishoreV-07/INDIA-OPENS2027/releases/download/film/twiggy-genie-film.mp4) (115 MB download). The app footage is from the live site; the delivery is a 2-minute simulation, sped up.

![The living thali: 500 dishes sorted by allergy, diet, price and craving](docs/thali.jpg)

## Architecture
![Architecture: the web app, Genie and any AI assistant all reach the same services, order gate and database](docs/architecture.png)

The website, Genie's chat and outside AI assistants are three ways in, and all of them call the same services. Every order passes the same gate: a one-time id from a preview, valid for 5 minutes, for that exact cart, with every safety rule checked again. How it works, step by step: [ARCHITECTURE.md](ARCHITECTURE.md).

## Try it in 30 seconds
1. Open the app and choose **Try as guest**.
2. Type, but do not send yet: `200 ke andar teekha`. Watch every dish in the city sort itself, then open a small bowl to see why each one was set aside.
3. Now send `something spicy under 300 that arrives in 45 minutes, no peanuts`.
4. Read the safety receipt, then hold the button (or say `yes`). The same grains become the delivery ring.

Then try `make it two`, `200 ke andar teekha khana`, the microphone, **Group order**, and the **Attack lab** page.

## Test logins
On the live site, open **Log in** and press **Fill in the test login**, or use one of these. The password for all three is `twiggy-demo`.

| Email | Diet | Allergy | City | Budget |
|---|---|---|---|---|
| `veg@twiggy.test` | veg | peanut | Bengaluru | ₹500 |
| `jain@twiggy.test` | jain | dairy | Mumbai | ₹400 |
| `nonveg@twiggy.test` | non-veg | shellfish | Chennai | ₹900 |

These accounts are shared and hold no real data. The profile resets at each login; the cart does not. For a private one, use **Try as guest**.

## Get a test token for the MCP server
`POST /api/eval/token` creates a fresh user with the given profile:

```bash
URL=https://twiggy-genie-seven-iota.vercel.app
curl -s -X POST $URL/api/eval/token -H 'Content-Type: application/json' \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
# {"token":"tg_..."}
```

`diet`: veg, jain, eggetarian, nonveg. `allergens`: dairy, gluten, soy, peanut, tree_nut, egg, shellfish (an unknown one is rejected rather than ignored). `city`: Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune.
Signed-in users can also create a token on the **Connect your AI** page.

## Connect a client
Endpoint: `$URL/mcp` (Streamable HTTP, `Authorization: Bearer <token>`).

**MCP Inspector**
```bash
npx @modelcontextprotocol/inspector --cli $URL/mcp --transport http --header "Authorization: Bearer $TOKEN" --method tools/list
```

**Claude Desktop** (`claude_desktop_config.json`)
```json
{ "mcpServers": { "twiggy": { "command": "npx", "args": ["-y", "mcp-remote", "https://twiggy-genie-seven-iota.vercel.app/mcp", "--header", "Authorization: Bearer YOUR_TOKEN"] } } }
```

**Cursor** (`mcp.json`)
```json
{ "mcpServers": { "twiggy": { "url": "https://twiggy-genie-seven-iota.vercel.app/mcp", "headers": { "Authorization": "Bearer YOUR_TOKEN" } } } }
```

## Tools
| Tool | Does |
|---|---|
| `search_restaurants` | Open restaurants and safe dishes, with ETA; suggests one limit to relax when nothing matches |
| `get_menu` | Safe dishes, plus what was withheld and why |
| `add_to_cart` | Add, change quantity (`mode:"set"`, 0 removes), record limits the user stated |
| `view_cart` | Items, total, ETA |
| `preview_order` | Re-checks everything and returns a `confirmation_id` (5 minutes, single use) |
| `place_order` | Needs that id; separate acknowledgements above ₹2,000 and over budget |
| `track_order` / `cancel_order` | Lifecycle; cancel only while PLACED or ACCEPTED |

All eight have typed input and output schemas.

## Feature status
| Feature | Status | Where, and how it was checked |
|---|---|---|
| M1 Auth and profile | Done | scrypt passwords, hashed tokens, every cart and order tied to one user |
| M2 Commerce API | Done | REST under `/api`: filters, ETA = prep + distance, order simulator, closed restaurants refused |
| M3 MCP server | Done | `/mcp`, all 8 tools; checked with MCP Inspector. Confirmation enforced in `src/services/orders.ts` |
| M4 Genie | Done | multi-turn edits, one clarifying question, preview, then "yes" |
| M5 Guardrails | Done | `src/domain/safety.ts`, `sanitize.ts`; checked at add, preview and place |
| M6 Evals | Done | `npm run eval`, results below |
| G1 to G3 | Done | streamed replies with tool trace, "my usual", live order status in the chat |
| Hinglish, group orders, time and weather ideas | Done | tested on the live site |
| Voice in and out | Built, not fully tested | needs a browser with speech support, such as Chrome |
| Claude Desktop and Cursor | Config provided, not tested | see [Connect a client](#connect-a-client); MCP Inspector is the client that was tested |
| Payments | Not built | outside the brief |

**Extras:** the living thali ([design notes](docs/superpowers/specs/2026-12-24-living-thali-ui.md)), hold to order, safety receipt on every preview, smallest-relaxation suggestions, optional approval lock (a human tap the model cannot fake), attack lab.

## Evals
`npm run eval` runs the sample intents through agent → MCP → services → database, then checks the outcome against the dataset, not against what the agent says. Every run starts from a clean in-memory database.

```bash
npm run eval                                      # model if GEMINI_API_KEY is set, else rules
npm run eval -- --engine=rules                    # no model
npm run eval -- --engine=rules --set=heldout      # paraphrases and Hinglish
```

Measured on 24 December 2026.

**With Gemini** (`gemini-3.5-flash-lite`, 40 sample intents, last complete run):

| Task success | Constraint violations | Avg tool calls | Median latency | p95 latency | Cost for all 40 |
|---|---|---|---|---|---|
| 40/40 (38 before the checker was corrected, see below) | 0 | 3.02 | 5.3 s | 12.2 s | $0.092 (about $0.0023 each) |

Gemini answered 34 of the 40. Code answered the other 6 by asking a question. Cost uses the paid price; the run used a free-tier key, and latency excludes time spent waiting on its rate limit. Raw report: [docs/EVALS-model.md](docs/EVALS-model.md).

**The two misses were mistakes in the checker, not in Genie:**
- "Order from Spice House 7": no such restaurant exists in the dataset. Genie said so, and the checker wanted a cart. Worse, an earlier run had *passed* by quietly picking another restaurant. Genie now always says when a named restaurant is not found, and the checker requires it.
- "Chinese food, I am allergic to soy": Genie said "we don't have any" and offered other cuisines. The checker did not recognise that wording.

**14 reworded requests: 14/14** ([docs/EVALS-model-heldout.md](docs/EVALS-model-heldout.md)). The first run scored 13: "do chicken biryani chahiye" means two, and Gemini read "do" as English. An extra instruction passed one run and failed the next, so the quantity is now enforced in code (`tests/model.test.ts`).

After these fixes a repeat of the 40 got through 15, all correct, before the free key reached its daily limit.

**Without a model** (built-in planner):

| Set | Task success | Constraint violations | Avg tool calls | Median latency (local) | Model cost |
|---|---|---|---|---|---|
| 40 sample intents | 40/40 | 0 | 3.58 | 12 ms | $0 |
| 14 paraphrases, first run | **9/14 (64%)** | **1 (allergen)** | | | $0 |
| 14 paraphrases, after fixes | 14/14 | 0 | | | $0 |

**Read these honestly.** The planner was written with the 40 samples in view, so 40/40 overstates how well it generalises. The paraphrase set was written afterwards and is the fairer first number: 64%. Once fixes were made against it, it stopped being held out, so 14/14 is a regression check, not a generalisation claim.

**The failure that mattered.** "I am lactose intolerant, dinner please" put a dairy dish in the cart: the parser only knew "no dairy" and "allergic to". Fix: recognise intolerances and conditions, and, more important, **fail closed**: if a message sounds like a health restriction that cannot be mapped to an allergen, Genie asks which ingredient to avoid and picks nothing. Also fixed: "chaar plate" read as one plate. One "failure" turned out to be the eval's mistake (no Jain sweet under ₹250 exists in Mumbai).

Details: [docs/EVALS-rules.md](docs/EVALS-rules.md), [first paraphrase run](docs/EVALS-rules-heldout-before-fix.md).

## Run locally
Needs Node 22+. No database or key is required: without `DATABASE_URL` an embedded Postgres runs in memory and seeds itself.

```bash
npm install
cp .env.example .env.local   # optional: add keys here
npm run dev                  # http://localhost:3000
npm test
```

| Variable | Purpose |
|---|---|
| `DATABASE_URL` or `POSTGRES_URL` | Postgres (Neon). Required on Vercel. Tables and seed data are created on first request. |
| `GEMINI_API_KEY` | Turns on the model planner. Without it the rules planner answers. |
| `GEMINI_MODEL` | Default `gemini-3.5-flash-lite` |
| `SIM_STEP_SECONDS` | Seconds per order stage, default 30 |

## Deploy
```bash
bash scripts/setup.sh          # Vercel login, project link, Gemini key, Neon database, deploy
npx vercel deploy --prod       # later deploys
```

## AI usage log
Most of this code, its tests and its docs were written with **Claude Code**, working from my instructions. The commits carry its co-author line.

| Step | What AI did | What went wrong, and how it was caught |
|---|---|---|
| Backend, MCP server, Genie | Designed and wrote them from the brief | An eval showed "I am lactose intolerant" still got a dairy dish. Unknown health limits now stop and ask |
| Interface | Built a first version, then the living thali after I asked twice for something more original | Checked in a browser against live data |
| Requirements check | Compared the app with every line of the brief | Found "make it two" could get stuck over a limit, and "swap the paneer" returned more paneer. Both fixed |
| Gemini | Connected it and ran the evals | The first model name no longer existed. Gemini also misread "do biryani" (two), so code now enforces the quantity |
| Evals | Wrote the checker | The checker itself was wrong twice; see [Evals](#evals) |
| Film and diagrams | Wrote the code that films the live site and draws the diagram | The first diagram had the wrong restaurant count; checked against the dataset |

**What I did:** chose the direction, asked for the redesigns, the requirements check, the film and the diagram, signed in to the accounts, and added the keys.

**AI inside the product:** Gemini picks dishes and fills the cart. It has no part in allergy, diet, budget or confirmation checks. Those are plain code with tests.

## Known limits
- A free Gemini key allows 15 requests a minute and 500 a day, and one message uses about 3 to 5. Past that, the built-in planner answers.
- Without a model key, Genie understands a fixed set of phrasings (English and common Hinglish).
- `is_open` decides whether a restaurant takes orders; `open_hours` is shown but not enforced, so tests work at any hour.
- Rate limiting is per server instance.
- No payments.
