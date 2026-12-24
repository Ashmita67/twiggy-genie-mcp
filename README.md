# Twiggy Genie

An AI-powered food ordering platform that exposes Twiggy's catalogue, cart, and order lifecycle as a stateless remote **MCP (Model Context Protocol)** server, paired with **Genie**, a streaming web chat agent.

**Live Demo:** `<LIVE_DEMO_URL>`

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

## MCP Tools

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

## Local Setup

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
BASE_URL=https://your-deployment.vercel.app npm run eval
```

## Eval Results

| Run | Score | Avg Latency | p95 Latency |
| --- | --- | --- | --- |
| Latest | `X/10` | `<avg> ms` | `<p95> ms` |
