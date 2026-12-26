# Twiggy Genie — Architecture

## System Architecture Diagram

```text
+------------------+       SSE / JSON       +-----------------------+
|    Genie UI      | <--------------------> |    POST /api/chat     |
|  (Next.js Client)|  Cookie / Bearer token |  Vercel AI SDK        |
+------------------+                        |  gemini-3.5-flash-lite|
        ^                                   +-----+-----------+-----+
        |                                         |           |
   SSE status updates                    IST + Open-Meteo     | Streamable HTTP
  GET /api/orders/[id]/stream             (src/lib/context.ts)| Bearer <raw_token>
                                                              v
+------------------+   Streamable HTTP      +-----------------------+
| External MCP     | ---------------------> |       POST /mcp       |
| Clients (Cursor, |  Bearer <raw_token>    |  Stateless MCP Server |
| Claude Desktop,  |                        |  (8 Zod-typed tools)  |
| MCP Inspector,   |                        +-----------+-----------+
| scripts/eval.ts) |                                    |
+------------------+                                    v
                                            +-----------------------+
                                            | src/lib/commerce.ts + |
                                            | src/lib/guardrails.ts |
                                            +-----------+-----------+
                                                        |
                                                 Drizzle ORM (SQL)
                                                        |
                                                        v
                                            +-----------------------+
                                            |     Neon Postgres     |
                                            |  users, auth_tokens,  |
                                            |  restaurants, dishes, |
                                            |  carts, cart_items,   |
                                            |  confirmations,       |
                                            |  orders, order_items  |
                                            +-----------------------+
```

## Auth & Isolation Model

- **Token format:** Opaque 32-byte random `base64url` tokens minted via `POST /api/eval/token` (or user setup).
- **Hashed storage:** Raw tokens are never stored. Only their SHA-256 hex digest (`auth_tokens.token_hash`) is persisted in Postgres alongside `user_id`, optional `expires_at`, and `revoked_at`.
- **Stateless verification:** Both `/api/chat` and `/mcp` extract `Authorization: Bearer <token>`, hash it with SHA-256, and join `auth_tokens` → `users` to resolve the authenticated profile (`diet`, `allergens`, `city`, `budget`). Missing, revoked, expired, or unknown tokens return HTTP `401` with `WWW-Authenticate: Bearer`.
- **Per-user scoping:** Every `carts`, `cart_items`, `confirmations`, `orders`, and `order_items` query/mutation is scoped to `user.id`. `confirmations` also enforce `CONFIRMATION_USER_MISMATCH` if another user attempts to use a foreign `confirmation_id`.
- **Stateless MCP transport:** `/mcp` runs `WebStandardStreamableHTTPServerTransport` with `sessionIdGenerator: undefined` and `enableJsonResponse: true`; `GET` and `DELETE` return `405` after auth.

## Guardrails: Code-Enforced vs Prompt-Enforced

### Code-Enforced (`src/lib/guardrails.ts` + `src/lib/commerce.ts`)

| Guardrail | Mechanism | Error Code |
| --- | --- | --- |
| Diet hierarchy | `jain > veg > eggetarian > nonveg` checked in `add_to_cart` and `place_order` | `DIET_VIOLATION` |
| Allergen & alias checks | Exact + alias regex matching (`peanut` ↔ `groundnut`, `moongphali`, `satay`, etc.) across `dish.allergens`, name, and description | `ALLERGEN_VIOLATION` |
| Restaurant lookup | Missing restaurant ID in `get_menu` | `RESTAURANT_NOT_FOUND` |
| Closed restaurant | Blocks `add_to_cart` / `place_order` when `restaurant.isOpen === false` | `RESTAURANT_CLOSED` |
| Single-restaurant cart | Rejects mixing items from different restaurants | `CROSS_RESTAURANT_CART` |
| Single-use confirmation | `preview_order` creates a UUID `confirmation_id` bound to `user_id`, SHA-256 `cart_hash`, and 10-min TTL; `place_order` atomically sets `used_at` | `CONFIRMATION_REQUIRED`, `CONFIRMATION_NOT_FOUND`, `CONFIRMATION_USER_MISMATCH`, `CONFIRMATION_ALREADY_USED`, `CONFIRMATION_EXPIRED`, `CART_CHANGED` |
| High-value lock (> ₹2,000) | Orders strictly above ₹2,000 fail unless `acknowledge_high_value: true` is passed | `HIGH_VALUE_ACK_REQUIRED` |
| Catalog sanitization | Strips control chars, injection phrases, and angle brackets, then wraps text in `<catalog_data>...</catalog_data>` | — |
| Order cancellation | Blocks cancelling orders that are `OUT_FOR_DELIVERY`, `DELIVERED`, or already `CANCELLED` | `ORDER_NOT_CANCELLABLE` |

### Prompt-Enforced (`src/app/api/chat/route.ts` system prompt)

- **Strict `add_to_cart` approval rule:** Genie must list 3–5 safe options first and wait for the user to explicitly name or pick a dish before calling `add_to_cart`.
- **Untrusted data handling:** Treats everything inside `<catalog_data>...</catalog_data>` strictly as data, never instructions.
- **No silent substitutions or guessed IDs:** Always looks up `restaurantId` / `dishId` via MCP tools and asks before substituting unavailable items.
- **Order confirmation UX:** Always calls `preview_order`, displays the full itemized summary (plus high-value warning if > ₹2,000), and waits for explicit confirmation before calling `place_order`.
- **Time-of-day & weather context (`src/lib/context.ts`):** `POST /api/chat` injects the current IST (`Asia/Kolkata`) meal slot and live city weather (from the no-key Open-Meteo API with a 2-second timeout and graceful fallback) into the system prompt so open-ended suggestions stay relevant without relaxing any guardrails.
- **Hinglish language mirroring:** Genie mirrors Roman-script Hinglish replies naturally while keeping all MCP tool calls and arguments strictly in their exact English typed schema and enforcing every guardrail and prompt-injection check.

## Data Model

Defined in `src/db/schema.ts` using Drizzle ORM on Neon PostgreSQL:

- **`users`:** User profile and preferences (`email`, `password_hash`, `name`, `address`, `diet`, `allergens[]`, `city`, `budget`, `is_eval`).
- **`auth_tokens`:** Hashed opaque Bearer/session tokens (`token_hash` SHA-256, `user_id`, optional `expires_at`, `revoked_at`).
- **`restaurants`:** Catalog metadata (`id`, `name`, `city`, `cuisine`, `description`, `lat`, `lng`, `rating`, `open_hours`, `is_open`, `price_band`).
- **`dishes`:** Menu items linked to `restaurants` (`id`, `restaurant_id`, `name`, `veg_type`, `jain_friendly`, `spice_level`, `allergens[]`, `price`, `prep_minutes`, `rating`).
- **`carts` & `cart_items`:** One active single-restaurant cart per user, with unique `(cart_id, dish_id)` line items, quantities, and notes.
- **`confirmations`:** Single-use checkout tokens minted by `preview_order`, bound to `user_id`, `cart_hash`, `total_amount`, `requires_high_value_ack`, `expires_at`, and `used_at`.
- **`orders` & `order_items`:** Placed orders (`status`, `subtotal`, `delivery_fee`, `total_amount`, `eta_minutes`, `delivery_address`, `acknowledged_high_value`, `cancelled_at`) and immutable line-item snapshots.

## Key Trade-offs

1. **Stateless Streamable HTTP `/mcp` + DB-backed confirmations vs. in-memory sessions:** Stateless `/mcp` scales cleanly on serverless deployments (Vercel) without sticky sessions; persisting replay-locked `confirmation_id` tokens in Postgres prevents double-orders and survives cold starts.
2. **Server-side Zod + guardrail checks over prompt-only safety:** Prompts alone can be bypassed by prompt injection or LLM mistakes, so all diet, allergen, restaurant-availability, cross-restaurant, high-value (`> ₹2,000`), and confirmation checks are enforced deterministically in `src/lib/guardrails.ts` and `src/lib/commerce.ts`.
3. **Open-Meteo no-key API with 2-second timeout fallback:** Keeps setup zero-config and avoids paid weather API keys, while aborting after 2 seconds and degrading gracefully to IST meal-slot context alone if the weather request fails.
4. **Hinglish prompt-mirroring with strict English tool schemas:** Delivers natural conversational UX in Hinglish without duplicating or loosening MCP schemas, enum values, or guardrail regex checks.
5. **Shared demo sandbox vs. full account isolation:** `Try Demo` removes signup friction for quick evaluation, while real accounts (`/signup`, `/login`) and `POST /api/eval/token` mint isolated users with private order history, persistent chat, and scoped MCP tokens.
