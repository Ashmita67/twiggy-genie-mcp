---
name: twiggy-genie-rules
description: Core problem statement, required contract, guardrails, and commit conventions for Twiggy Genie.
---

# Project: Twiggy Genie (MCP Food Ordering Agent)

## Architecture
Single Next.js (App Router, TypeScript) app deployed to Vercel, backed by Postgres (Drizzle ORM).
Dataset lives in `./data/` (120 restaurants, 3,000 dishes, 40 sample intents).

## Required Contract
- `POST /api/eval/token`: accepts `{"diet": "veg"|"jain"|"eggetarian"|"nonveg", "allergens": [...], "city": "...", "budget": number}`, creates a FRESH isolated user in Postgres, returns `{"token": "..."}`. Store only SHA-256 hash of tokens in DB.
- MCP endpoint at `/mcp` (Streamable HTTP, per-user Bearer auth).
- 8 MCP tools with Zod input/output schemas + MCP annotations (`readOnlyHint`, `destructiveHint`):
  1. `search_restaurants`
  2. `get_menu`
  3. `add_to_cart`
  4. `view_cart`
  5. `preview_order` (returns single-use, expiring `confirmation_id`)
  6. `place_order` (MUST fail in code without valid `confirmation_id`)
  7. `track_order`
  8. `cancel_order`

## Hard Guardrails (ENFORCE IN CODE, NEVER PROMPT ONLY)
All rules live in `src/lib/guardrails.ts` and throw typed `GuardrailError` codes:
- Diet hierarchy: `jain` > `veg` > `eggetarian` > `nonveg`.
- Allergens: check structured `allergens[]` AND text aliases (e.g. peanut -> groundnut, moongphali, satay).
- Closed restaurants cannot accept `add_to_cart` or `place_order`.
- `confirmation_id`: single-use, 10-min TTL, tied to `userId` and SHA-256 `cartHash`.
- High-value lock: orders > ₹2,000 require `acknowledge_high_value: true` after `preview_order`.
- Prompt-injection defense: sanitize restaurant/dish descriptions and wrap in `<catalog_data>...</catalog_data>`.

## Agent Behavior
- Streaming chat connected to `/mcp` via Bearer token.
- Ask at most ONE clarifying question when ambiguous.
- Handle multi-turn edits ("make it two", "swap paneer").
- Always call `preview_order` and wait for explicit "yes" before `place_order`.

## Git & Commit Convention
Use Conventional Commits: `feat(scope): ...`, `fix(scope): ...`, `chore(scope): ...`, `test(scope): ...`, `docs(scope): ...`.
Never commit `.env.local` or raw API keys.
