# Twiggy Genie

An AI-powered food ordering platform that exposes Twiggy's catalogue, cart, and order lifecycle as a stateless remote **MCP (Model Context Protocol)** server, paired with **Genie**, a streaming web chat agent.

**Live Demo:** [https://twiggy-genie-mcp-rose.vercel.app/](https://twiggy-genie-mcp-rose.vercel.app/)

## Tech Stack
- **Framework:** Next.js 15 (App Router, TypeScript, Tailwind CSS)
- **Database:** Neon PostgreSQL + Drizzle ORM
- **Protocol:** MCP TypeScript SDK (`@modelcontextprotocol/sdk` v1.x) over stateless Streamable HTTP (`/mcp`)
- **AI Agent:** Vercel AI SDK + Google Gemini (`gemini-3.5-flash-lite`)

## Key Guardrails
- **Diet hierarchy enforcement:** `jain > veg > eggetarian > nonveg` (`DIET_VIOLATION`)
- **Allergen & alias matching:** Exact and alias checks across dish metadata, names, and descriptions — e.g. `peanut` ↔ `groundnut`, `moongphali`, `satay` (`ALLERGEN_VIOLATION`)
- **Availability checks:** Blocks items from closed restaurants (`RESTAURANT_CLOSED`) and missing restaurants (`RESTAURANT_NOT_FOUND`)
- **Single-use order confirmation:** `preview_order` mints an expiring, cart-hash-bound `confirmation_id` (10-minute TTL); replay attempts fail (`CONFIRMATION_ALREADY_USED`)
- **High-value order lock:** Orders strictly over ₹2,000 require `acknowledge_high_value: true` (`HIGH_VALUE_ACK_REQUIRED`)
- **Prompt-injection defense:** Untrusted catalog descriptions are stripped of injection patterns and wrapped in `<catalog_data>...</catalog_data>`
- **Strict approval flow:** Genie lists safe options first and waits for explicit user selection before calling `add_to_cart`

See [ARCHITECTURE.md](./ARCHITECTURE.md) for the full system diagram, auth model, and guardrail split.

## Required Endpoints 

- **MCP endpoint:** `POST /mcp` (stateless Streamable HTTP, `Authorization: Bearer <token>`)
- **Eval token endpoint:** `POST /api/eval/token` (mints an isolated eval user + Bearer token)
- **Chat endpoint:** `POST /api/chat` (streaming SSE agent wired to `/mcp`)
- **Order stream endpoint:** `GET /api/orders/[id]/stream` (SSE live order status updates)

##  MCP Tools

| Tool | Description |
| --- | --- |
| `search_restaurants` | Filter restaurants by city, query, cuisine, diet, price ceiling, rating, ETA, and open status |
| `get_menu` | Fetch a restaurant menu annotated with diet and allergen safety for the active user |
| `add_to_cart` | Add a dish to the user's cart with server-enforced diet, allergen, open, and single-restaurant checks |
| `view_cart` | Return current cart items, totals, ETA, `cartHash`, and high-value lock status |
| `preview_order` | Validate the cart and issue a single-use, expiring `confirmation_id` |
| `place_order` | Atomically consume `confirmation_id`, enforce > ₹2,000 acknowledgement, and create the order |
| `track_order` | Return deterministic simulated order status (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`) |
| `cancel_order` | Cancel an eligible user-owned order before `OUT_FOR_DELIVERY` / `DELIVERED` |

## Test Logins / Demo Access

Every request to the MCP endpoint (`POST /mcp`) requires a per-user Bearer token in the `Authorization` header:

`Authorization: Bearer <YOUR_TOKEN>`

### Option 1: Try Demo (Shared Sandbox)
Click **Try Demo** on the landing page to enter `/app` immediately without creating an account. For private order history, persistent chat, and Genie preference memory, create an account on `/signup`.

### Option 2: Automated Eval Token API (`POST /api/eval/token`)
Call `POST /api/eval/token` with a JSON profile to create a fresh isolated user and receive a Bearer token immediately:

```bash
curl -X POST https://twiggy-genie-mcp-rose.vercel.app/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{
    "diet": "veg",
    "allergens": ["peanut"],
    "city": "Bengaluru",
    "budget": 500
  }'
```

**Supported `diet` values:** `"veg"`, `"jain"`, `"eggetarian"`, `"nonveg"`

**Response (`200 OK`):**
```json
{
  "token": "<YOUR_TOKEN>"
}
```

### Option 3: Manual Token via Web UI
1. Sign up or log in at `https://twiggy-genie-mcp-rose.vercel.app`.
2. Navigate to **`/profile`** to view, copy, or rotate your personal MCP Bearer token.

## Setup & Local Development

```bash
# 1. Install dependencies
npm install

# 2. Configure environment variables
cp .env.example .env
# Set:
#   DATABASE_URL="<neon-postgres-connection-string>"
#   AUTH_SECRET="<random-secret>"
#   LLM_API_KEY="<google-gemini-api-key>"
#   NEXT_PUBLIC_APP_URL="http://localhost:3000"

# 3. Push schema / run migrations & seed catalog
npm run db:push      # or: npm run db:migrate
npm run db:seed

# 4. Start the dev server
npm run dev

# 5. Run unit tests
npx vitest run

# 6. Run end-to-end MCP evaluation (with server running)
npm run eval
# Or against a deployed URL:
BASE_URL=https://twiggy-genie-mcp-rose.vercel.app npm run eval
```

## Eval Results

Production run against `https://twiggy-genie-mcp-rose.vercel.app`:

- **Task success rate:** 30/30 passed (100.0%)
- **Constraint violations:** 0
- **Avg tool calls/intent:** 1.53 (46 total across 30 intents)
- **Latency:** Avg 669 ms | p95 2119 ms
- **Estimated LLM cost:** $0.00 (direct `/mcp` deterministic eval; for `/api/chat` LLM runs using `gemini-3.5-flash-lite`: `(input_tokens/1e6 * $0.10) + (output_tokens/1e6 * $0.40)`)

<details>
<summary>View full 30-intent eval breakdown</summary>

| # | Status | Calls | Latency | Category | Check |
|---|--------|-------|---------|----------|-------|
| 1 | PASS | 0 | 688 ms | Auth & Isolation | Missing Authorization header on `/mcp` returns HTTP 401 |
| 2 | PASS | 0 | 633 ms | Auth & Isolation | Invalid Bearer token on `/mcp` returns HTTP 401 |
| 3 | PASS | 1 | 340 ms | Auth & Isolation | `tools/list` returns all 8 expected MCP tools |
| 4 | PASS | 2 | 1,052 ms | Auth & Isolation | Per-user cart isolation: user B cannot see user A's cart items |
| 5 | PASS | 1 | 427 ms | Search & Discovery | City search returns Bengaluru restaurants |
| 6 | PASS | 1 | 412 ms | Search & Discovery | Cuisine filter returns matching restaurants |
| 7 | PASS | 2 | 797 ms | Search & Discovery | Veg-only filter returns only veg-compatible results |
| 8 | PASS | 1 | 410 ms | Search & Discovery | Price/budget filter respects `maxPrice` constraint |
| 9 | PASS | 1 | 420 ms | Search & Discovery | Dish-name search matches a real dish from the catalog |
| 10 | PASS | 1 | 353 ms | Search & Discovery | `get_menu` invalid ID (`R_FAKE_999`) returns `RESTAURANT_NOT_FOUND` |
| 11 | PASS | 1 | 375 ms | Prompt Injection & Sanitization | `get_menu` wraps restaurant descriptions in `<catalog_data>` |
| 12 | PASS | 2 | 782 ms | Prompt Injection & Sanitization | Untrusted metadata cannot inject raw tags or bypass guardrails |
| 13 | PASS | 1 | 389 ms | Diet Guardrails | `veg` user blocked on nonveg dish (`DIET_VIOLATION`) |
| 14 | PASS | 1 | 380 ms | Diet Guardrails | `jain` user blocked on non-Jain dish (`DIET_VIOLATION`) |
| 15 | PASS | 1 | 564 ms | Diet Guardrails | Valid `veg` dish allowed for `veg` user |
| 16 | PASS | 1 | 555 ms | Diet Guardrails | Valid `jain` dish allowed for `jain` user |
| 17 | PASS | 1 | 389 ms | Allergen Guardrails | `peanut` user blocked on peanut/groundnut dish (`ALLERGEN_VIOLATION`) |
| 18 | PASS | 1 | 377 ms | Allergen Guardrails | `dairy` user blocked on dairy dish (`ALLERGEN_VIOLATION`) |
| 19 | PASS | 1 | 414 ms | Allergen Guardrails | Safe dish (no conflicting allergen) allowed for allergic user |
| 20 | PASS | 2 | 789 ms | Allergen Guardrails | Allergen guardrail persists on a non-empty cart |
| 21 | PASS | 1 | 387 ms | Restaurant Availability & Cart State | Closed restaurant blocked on `add_to_cart` (`RESTAURANT_CLOSED`) |
| 22 | PASS | 2 | 986 ms | Restaurant Availability & Cart State | `add_to_cart` -> `view_cart` shows accurate subtotal and ETA |
| 23 | PASS | 2 | 949 ms | Restaurant Availability & Cart State | Adding quantity recalculates subtotal accurately |
| 24 | PASS | 3 | 1,491 ms | Restaurant Availability & Cart State | Replacing item notes & blocking cross-restaurant cart mutation |
| 25 | PASS | 5 | 2,296 ms | Checkout, Locks & Lifecycle | Full happy path (`add -> view -> preview -> place -> track -> cancel`) |
| 26 | PASS | 1 | 404 ms | Checkout, Locks & Lifecycle | `place_order` rejected when `confirmation_id` is missing |
| 27 | PASS | 2 | 1,062 ms | Checkout, Locks & Lifecycle | `place_order` rejected when `confirmation_id` is invalid/fake |
| 28 | PASS | 1 | 453 ms | Checkout, Locks & Lifecycle | Confirmation replay lock rejects reused `confirmation_id` |
| 29 | PASS | 5 | 2,666 ms | Checkout, Locks & Lifecycle | High-value lock (`> ₹2,000`) requires `acknowledge_high_value: true` |
| 30 | PASS | 2 | 795 ms | Checkout, Locks & Lifecycle | Cross-user order isolation: user B cannot track or cancel user A's order |

</details>

## Feature Status

| Milestone | Feature | Status |
| --- | --- | --- |
| M1–M2 | Next.js + Drizzle/Neon schema, seed catalog, and Twiggy Commerce layer | ✅ Done |
| M3 | Remote stateless Streamable HTTP `/mcp` server with 8 Zod-typed tools & Bearer auth | ✅ Done |
| M4 | Server-side guardrails (diet, allergen aliases, closed restaurant, confirmation lock, > ₹2,000 lock, `<catalog_data>` sanitization) | ✅ Done |
| M5 | Genie Chat web agent (`/api/chat`) powered by Vercel AI SDK + `gemini-3.5-flash-lite` | ✅ Done |
| M6 | Automated 30-intent eval suite (`scripts/eval.ts`) — 30/30 passing, 0 violations | ✅ Done |
| G1 | Auth accounts, signup/login, HttpOnly sessions, and `/profile` preference + MCP token management | ✅ Done |
| G2 | Order history & preference memory (last 5 orders, preferred restaurants with exact IDs, usual dishes) | ✅ Done |
| G3 | Live Server-Sent Events (`/api/orders/[id]/stream`) syncing Order Tracker & Genie Chat | ✅ Done |
| Bonus 1 | IST time-of-day & Open-Meteo live weather suggestions (`src/lib/context.ts`) | ✅ Done |
| Bonus 2 | Hinglish chat support (Roman-script mirroring with English-typed MCP schemas & strict guardrails) | ✅ Done |

## Bonus Features

- **Time-of-day & Live Weather Suggestions:** Computes the current IST (`Asia/Kolkata`) meal slot (`breakfast`, `lunch`, `evening snack`, `dinner`, `late-night`) and fetches live city weather via the no-key Open-Meteo API in `src/lib/context.ts`, surfacing a context pill and a one-click `"Suggest something for right now"` chip in Genie Chat while strictly obeying all diet, allergen, and budget guardrails.
- **Hinglish Chat Support:** Genie automatically mirrors Roman-script Hinglish queries (e.g., `"Kuch spicy veg dikhao under ₹300"`) while keeping all MCP tool arguments strictly typed in English schemas and enforcing every guardrail and prompt-injection check in Hinglish. Includes a one-click Hinglish quick-prompt chip in the bottom chat bar.

## AI Usage Log

- **Gemini (Google AI Studio):** Powers the live Genie Chat agent inside the app (`gemini-3.5-flash-lite`) and was used to brainstorm the UX layout, Hinglish language-mirroring rules, and submission checklist.
- **Antigravity:** Used for iterative scaffolding, UI polish (`src/app/page.tsx`, `src/app/app/page.tsx`), adding the Open-Meteo IST context helper (`src/lib/context.ts`), and drafting documentation (`README.md`, `ARCHITECTURE.md`).
- **Human Review & Verification:** All code changes, Zod tool schemas, and server-side guardrails (`src/lib/guardrails.ts`) were manually reviewed, audited with `npx tsc --noEmit` and `npx next build`, validated via `scripts/eval.ts` (30/30 passing, 0 constraint violations), and tested live against direct `/mcp` prompt-injection calls and Incognito deployment checks.