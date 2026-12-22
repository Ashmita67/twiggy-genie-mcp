# Twiggy Genie

An AI-powered food ordering platform that exposes Twiggy's catalogue, cart, and order lifecycle as a remote **MCP (Model Context Protocol)** server, alongside **Genie**, its streaming web chat agent.

Users can order in natural language from any MCP-capable assistant (Claude Desktop, Cursor, MCP Inspector) or the built-in web UI, with hard safety guardrails enforced in code.

## Architecture
- **Commerce API:** Next.js (App Router) + Postgres (Neon) via Drizzle ORM — restaurants, menus, carts, orders, and a deterministic order-status simulator (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`).
- **MCP Server (`/mcp`):** Stateless Streamable HTTP endpoint authenticated per user via Bearer tokens.
- **Genie Web Agent:** Streaming chat UI connected directly to `/mcp` with tool-call traces and a live cart panel.
- **Code-Enforced Guardrails (`src/lib/guardrails.ts`):** Diet hierarchy (`jain > veg > eggetarian > nonveg`), allergen alias checks, closed-restaurant blocking, single-use expiring `confirmation_id` from `preview_order`, ₹2,000 high-value lock, and prompt-injection sanitization.

## Tech Stack
- **Framework:** Next.js 15 (App Router, TypeScript, Tailwind CSS)
- **Database:** PostgreSQL (Neon) + Drizzle ORM
- **Protocol:** Model Context Protocol (MCP) over Streamable HTTP
- **Dataset:** 120 restaurants, 3,000 dishes, and 40 sample intents (`./data/`)

## Getting Started

```bash
# 1. Install dependencies
npm install

# 2. Configure environment variables
cp .env.example .env
# Fill in DATABASE_URL, AUTH_SECRET, LLM_API_KEY, NEXT_PUBLIC_APP_URL

# 3. Push schema & seed dataset
npx drizzle-kit push
npx tsx scripts/seed.ts

# 4. Run locally
npm run dev
1q