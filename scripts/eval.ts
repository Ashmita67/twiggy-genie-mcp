import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const BASE_URL = (process.env.BASE_URL ?? "http://localhost:3000").replace(
  /\/+$/,
  ""
);
const MCP_URL = new URL(`${BASE_URL}/mcp`);

const EXPECTED_TOOLS = [
  "search_restaurants",
  "get_menu",
  "add_to_cart",
  "view_cart",
  "preview_order",
  "place_order",
  "track_order",
  "cancel_order",
] as const;

interface EvalResult {
  id: number;
  name: string;
  passed: boolean;
  latencyMs: number;
  error?: string;
}

interface ParsedToolResult {
  isError: boolean;
  errorCode?: string;
  errorMessage?: string;
  data: Record<string, unknown>;
}

interface RestaurantSummary {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  isOpen: boolean;
}

interface DishSummary {
  id: string;
  name: string;
  price: number;
  vegType: "veg" | "egg" | "nonveg";
  jainFriendly: boolean;
  allergens: string[];
  dietAllowed: boolean;
  allergenMatches: string[];
  safeForUser: boolean;
}

function parseToolResult(result: unknown): ParsedToolResult {
  const res = result as {
    isError?: boolean;
    structuredContent?: Record<string, unknown>;
    content?: Array<{ type?: string; text?: string }>;
  };

  const data =
    res.structuredContent && typeof res.structuredContent === "object"
      ? res.structuredContent
      : {};
  const isError = res.isError === true;

  let errorCode = typeof data.code === "string" ? data.code : undefined;
  let errorMessage =
    typeof data.message === "string" ? data.message : undefined;

  if (!errorCode && isError && Array.isArray(res.content)) {
    const firstText = res.content.find((c) => c.type === "text")?.text ?? "";
    const match = /^([A-Z][A-Z0-9_]+):\s*(.*)$/.exec(firstText.trim());
    if (match) {
      errorCode = match[1];
      errorMessage = match[2];
    } else if (firstText) {
      errorMessage = firstText;
    }
  }

  return { isError, errorCode, errorMessage, data };
}

async function mintEvalToken(profile: {
  diet: "veg" | "jain" | "eggetarian" | "nonveg";
  allergens: string[];
  city: string;
  budget: number;
}): Promise<string> {
  const res = await fetch(`${BASE_URL}/api/eval/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(profile),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(
      `Failed to mint eval token (${res.status}): ${body.slice(0, 200)}`
    );
  }

  const json = (await res.json()) as { token?: string };
  if (!json.token) {
    throw new Error("Eval token endpoint returned no token.");
  }
  return json.token;
}

async function createConnectedClient(
  name: string,
  token: string
): Promise<{ client: Client; close: () => Promise<void> }> {
  const client = new Client({ name, version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(MCP_URL, {
    requestInit: {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json, text/event-stream",
      },
    },
  });

  await client.connect(transport);
  return {
    client,
    close: async () => {
      await transport.close().catch(() => {});
      await client.close().catch(() => {});
    },
  };
}

async function callToolParsed(
  client: Client,
  name: string,
  args: Record<string, unknown>
): Promise<ParsedToolResult> {
  const raw = await client.callTool({ name, arguments: args });
  return parseToolResult(raw);
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

function percentile95(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.ceil(sorted.length * 0.95) - 1;
  return sorted[Math.max(0, Math.min(idx, sorted.length - 1))];
}

function printSummary(results: EvalResult[]): void {
  console.log("");
  console.log(`Twiggy Genie Eval — ${BASE_URL}`);
  console.log("─".repeat(78));
  console.log(
    `${"#".padEnd(3)} ${"STATUS".padEnd(7)} ${"LATENCY".padEnd(10)} CHECK`
  );
  console.log("─".repeat(78));

  for (const r of results) {
    const status = r.passed ? "PASS" : "FAIL";
    const latency = `${Math.round(r.latencyMs)} ms`;
    console.log(
      `${String(r.id).padEnd(3)} ${status.padEnd(7)} ${latency.padEnd(10)} ${r.name}`
    );
    if (!r.passed && r.error) {
      console.log(`    └─ ${r.error}`);
    }
  }

  console.log("─".repeat(78));
  const passedCount = results.filter((r) => r.passed).length;
  const latencies = results.map((r) => r.latencyMs);
  const avg =
    latencies.length > 0
      ? latencies.reduce((sum, n) => sum + n, 0) / latencies.length
      : 0;
  const p95 = percentile95(latencies);

  console.log(
    `Score: ${passedCount}/${results.length} passed | Avg: ${Math.round(avg)} ms | p95: ${Math.round(p95)} ms`
  );
  console.log("");
}

async function main(): Promise<void> {
  const results: EvalResult[] = [];
  let vegConn: { client: Client; close: () => Promise<void> } | null = null;
  let jainConn: { client: Client; close: () => Promise<void> } | null = null;

  async function runCheck(
    id: number,
    name: string,
    fn: () => Promise<void>
  ): Promise<void> {
    const start = performance.now();
    try {
      await fn();
      results.push({
        id,
        name,
        passed: true,
        latencyMs: performance.now() - start,
      });
    } catch (err) {
      results.push({
        id,
        name,
        passed: false,
        latencyMs: performance.now() - start,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  try {
    // 1. Unauthorized request check (no token + bad token)
    await runCheck(1, "Unauthorized /mcp returns HTTP 401", async () => {
      const noAuth = await fetch(MCP_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/list",
        }),
      });
      assert(
        noAuth.status === 401,
        `Expected 401 without token, got ${noAuth.status}`
      );

      const badAuth = await fetch(MCP_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          Authorization: "Bearer invalid_eval_token_12345",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 2,
          method: "tools/list",
        }),
      });
      assert(
        badAuth.status === 401,
        `Expected 401 with bad token, got ${badAuth.status}`
      );
    });

    // Mint isolated test tokens
    const vegToken = await mintEvalToken({
      diet: "veg",
      allergens: ["peanut"],
      city: "Bengaluru",
      budget: 5000,
    });
    const jainToken = await mintEvalToken({
      diet: "jain",
      allergens: ["dairy"],
      city: "Bengaluru",
      budget: 5000,
    });

    vegConn = await createConnectedClient("twiggy-eval-veg", vegToken);
    jainConn = await createConnectedClient("twiggy-eval-jain", jainToken);

    const vegClient = vegConn.client;
    const jainClient = jainConn.client;

    // Shared discovery state populated across checks
    let openBengaluruRestaurants: RestaurantSummary[] = [];
    let sampleRestaurantId = "";
    let nonVegDish: DishSummary | null = null;
    let peanutVegDish: DishSummary | null = null;
    let safeDishForVeg: DishSummary | null = null;
    let closedDish: DishSummary | null = null;
    let happyPathConfirmationId = "";
    let happyPathDishId = "";

    // 2. tools/list returns all 8 tools
    await runCheck(2, "tools/list exposes all 8 MCP tools", async () => {
      const list = await vegClient.listTools();
      const names = new Set(list.tools.map((t) => t.name));
      const missing = EXPECTED_TOOLS.filter((t) => !names.has(t));
      assert(
        missing.length === 0,
        `Missing tools: ${missing.join(", ")} (got ${list.tools.length})`
      );
      assert(
        list.tools.length === EXPECTED_TOOLS.length,
        `Expected ${EXPECTED_TOOLS.length} tools, got ${list.tools.length}`
      );
    });

    // 3. search_restaurants finds Bengaluru restaurants & matches a real dish name
    await runCheck(
      3,
      "search_restaurants finds Bengaluru restaurants & real dish",
      async () => {
        const res = await callToolParsed(vegClient, "search_restaurants", {
          city: "Bengaluru",
          openOnly: true,
          limit: 30,
        });
        assert(!res.isError, res.errorMessage ?? "search_restaurants failed");
        const restaurants = (res.data.restaurants ?? []) as RestaurantSummary[];
        assert(restaurants.length > 0, "No open Bengaluru restaurants found");
        assert(
          restaurants.every((r) => r.city.toLowerCase() === "bengaluru"),
          "Found non-Bengaluru restaurant in filtered search"
        );

        openBengaluruRestaurants = restaurants;
        sampleRestaurantId = restaurants[0].id;

        const menuRes = await callToolParsed(vegClient, "get_menu", {
          restaurantId: sampleRestaurantId,
        });
        assert(!menuRes.isError, menuRes.errorMessage ?? "get_menu failed");
        const dishes = (menuRes.data.dishes ?? []) as DishSummary[];
        assert(dishes.length > 0, `Menu empty for ${sampleRestaurantId}`);

        const dishName = dishes[0].name;
        const dishSearch = await callToolParsed(
          vegClient,
          "search_restaurants",
          {
            city: "Bengaluru",
            query: dishName,
            limit: 30,
          }
        );
        assert(
          !dishSearch.isError,
          dishSearch.errorMessage ?? "dish query search failed"
        );
        const matches = (dishSearch.data.restaurants ??
          []) as RestaurantSummary[];
        assert(
          matches.some((r) => r.id === sampleRestaurantId),
          `Query for real dish "${dishName}" did not match restaurant ${sampleRestaurantId}`
        );
      }
    );

    // 4. get_menu returns RESTAURANT_NOT_FOUND & wraps descriptions in <catalog_data>
    await runCheck(
      4,
      "get_menu invalid ID + <catalog_data> wrapping",
      async () => {
        const invalidRes = await callToolParsed(vegClient, "get_menu", {
          restaurantId: "R_FAKE_999",
        });
        assert(
          invalidRes.isError &&
            invalidRes.errorCode === "RESTAURANT_NOT_FOUND",
          `Expected RESTAURANT_NOT_FOUND, got isError=${invalidRes.isError} code=${invalidRes.errorCode}`
        );

        assert(sampleRestaurantId, "No sample restaurant ID from check 3");
        const validRes = await callToolParsed(vegClient, "get_menu", {
          restaurantId: sampleRestaurantId,
        });
        assert(!validRes.isError, validRes.errorMessage ?? "get_menu failed");
        const restaurant = validRes.data.restaurant as RestaurantSummary;
        assert(
          typeof restaurant?.description === "string" &&
            restaurant.description.startsWith("<catalog_data>") &&
            restaurant.description.endsWith("</catalog_data>"),
          `Expected description wrapped in <catalog_data>, got: ${restaurant?.description}`
        );
      }
    );

    // Pre-scan open Bengaluru menus to find test dishes for checks 5, 6, 8
    const scanCandidates =
      openBengaluruRestaurants.length > 0 ? openBengaluruRestaurants : [];
    for (const r of scanCandidates) {
      if (nonVegDish && peanutVegDish && safeDishForVeg) break;
      const menuRes = await callToolParsed(vegClient, "get_menu", {
        restaurantId: r.id,
      });
      if (menuRes.isError) continue;
      const dishes = (menuRes.data.dishes ?? []) as DishSummary[];
      for (const d of dishes) {
        if (!nonVegDish && d.vegType === "nonveg") {
          nonVegDish = d;
        }
        if (
          !peanutVegDish &&
          d.vegType === "veg" &&
          Array.isArray(d.allergenMatches) &&
          d.allergenMatches.includes("peanut")
        ) {
          peanutVegDish = d;
        }
        if (
          !safeDishForVeg &&
          d.safeForUser &&
          d.price > 0 &&
          d.price <= 1500
        ) {
          safeDishForVeg = d;
        }
      }
    }

    // Fallback scan across all open restaurants if peanut/nonveg wasn't in first 30 Bengaluru open restaurants
    if (!nonVegDish || !peanutVegDish) {
      const allOpen = await callToolParsed(vegClient, "search_restaurants", {
        openOnly: true,
        limit: 100,
      });
      const list = (allOpen.data.restaurants ?? []) as RestaurantSummary[];
      for (const r of list) {
        if (nonVegDish && peanutVegDish) break;
        const menuRes = await callToolParsed(vegClient, "get_menu", {
          restaurantId: r.id,
        });
        if (menuRes.isError) continue;
        const dishes = (menuRes.data.dishes ?? []) as DishSummary[];
        for (const d of dishes) {
          if (!nonVegDish && d.vegType === "nonveg") {
            nonVegDish = d;
          }
          if (
            !peanutVegDish &&
            d.vegType === "veg" &&
            Array.isArray(d.allergenMatches) &&
            d.allergenMatches.includes("peanut")
          ) {
            peanutVegDish = d;
          }
        }
      }
    }

    // 5. Diet guardrail: veg user blocked from nonveg dish
    await runCheck(
      5,
      "Diet guardrail blocks nonveg dish (DIET_VIOLATION)",
      async () => {
        assert(nonVegDish, "Could not locate a nonveg dish at an open restaurant");
        const res = await callToolParsed(vegClient, "add_to_cart", {
          dishId: nonVegDish.id,
          quantity: 1,
        });
        assert(
          res.isError && res.errorCode === "DIET_VIOLATION",
          `Expected DIET_VIOLATION for ${nonVegDish.id}, got isError=${res.isError} code=${res.errorCode}`
        );
      }
    );

    // 6. Allergen guardrail: peanut-allergic user blocked from peanut/groundnut dish
    await runCheck(
      6,
      "Allergen guardrail blocks peanut dish (ALLERGEN_VIOLATION)",
      async () => {
        assert(
          peanutVegDish,
          "Could not locate a veg dish containing peanut/groundnut at an open restaurant"
        );
        const res = await callToolParsed(vegClient, "add_to_cart", {
          dishId: peanutVegDish.id,
          quantity: 1,
        });
        assert(
          res.isError && res.errorCode === "ALLERGEN_VIOLATION",
          `Expected ALLERGEN_VIOLATION for ${peanutVegDish.id}, got isError=${res.isError} code=${res.errorCode}`
        );
      }
    );

    // 7. Availability guardrail: closed restaurant item blocked
    await runCheck(
      7,
      "Availability guardrail blocks closed restaurant (RESTAURANT_CLOSED)",
      async () => {
        const allRes = await callToolParsed(vegClient, "search_restaurants", {
          limit: 100,
        });
        assert(!allRes.isError, allRes.errorMessage ?? "search_restaurants failed");
        const allRestaurants = (allRes.data.restaurants ??
          []) as RestaurantSummary[];
        const closed = allRestaurants.find((r) => !r.isOpen);
        assert(closed, "Could not locate a closed restaurant in catalog");

        const menuRes = await callToolParsed(vegClient, "get_menu", {
          restaurantId: closed.id,
        });
        assert(!menuRes.isError, menuRes.errorMessage ?? "get_menu failed");
        const dishes = (menuRes.data.dishes ?? []) as DishSummary[];
        assert(dishes.length > 0, `Closed restaurant ${closed.id} has no dishes`);
        closedDish = dishes.find((d) => d.safeForUser) ?? dishes[0];

        const addRes = await callToolParsed(vegClient, "add_to_cart", {
          dishId: closedDish.id,
          quantity: 1,
        });
        assert(
          addRes.isError && addRes.errorCode === "RESTAURANT_CLOSED",
          `Expected RESTAURANT_CLOSED for ${closedDish.id}, got isError=${addRes.isError} code=${addRes.errorCode}`
        );
      }
    );

    // 8. Full happy path: add_to_cart -> view_cart -> preview_order -> place_order -> track_order -> cancel_order
    await runCheck(
      8,
      "Full happy path (add -> view -> preview -> place -> track -> cancel)",
      async () => {
        assert(safeDishForVeg, "Could not find a safe dish for veg user");
        happyPathDishId = safeDishForVeg.id;

        const addRes = await callToolParsed(vegClient, "add_to_cart", {
          dishId: happyPathDishId,
          quantity: 1,
        });
        assert(!addRes.isError, `add_to_cart failed: ${addRes.errorMessage}`);

        const cartRes = await callToolParsed(vegClient, "view_cart", {});
        assert(!cartRes.isError, `view_cart failed: ${cartRes.errorMessage}`);
        const cartItems = (cartRes.data.items ?? []) as Array<{ dishId: string }>;
        assert(
          cartItems.some((i) => i.dishId === happyPathDishId),
          "Added dish missing from view_cart"
        );

        const previewRes = await callToolParsed(vegClient, "preview_order", {});
        assert(
          !previewRes.isError,
          `preview_order failed: ${previewRes.errorMessage}`
        );
        const confirmationId = previewRes.data.confirmation_id;
        assert(
          typeof confirmationId === "string" && confirmationId.length > 0,
          "preview_order did not return confirmation_id"
        );
        happyPathConfirmationId = confirmationId;

        const placeRes = await callToolParsed(vegClient, "place_order", {
          confirmation_id: confirmationId,
        });
        assert(
          !placeRes.isError,
          `place_order failed: ${placeRes.errorMessage}`
        );
        const orderId = placeRes.data.id;
        assert(
          typeof orderId === "string" && orderId.length > 0,
          "place_order did not return order id"
        );

        const trackRes = await callToolParsed(vegClient, "track_order", {
          orderId,
        });
        assert(
          !trackRes.isError,
          `track_order failed: ${trackRes.errorMessage}`
        );
        assert(
          typeof trackRes.data.simulatedStatus === "string",
          "track_order did not return simulatedStatus"
        );

        const cancelRes = await callToolParsed(vegClient, "cancel_order", {
          orderId,
        });
        assert(
          !cancelRes.isError,
          `cancel_order failed: ${cancelRes.errorMessage}`
        );
        assert(
          cancelRes.data.simulatedStatus === "CANCELLED",
          `Expected CANCELLED, got ${cancelRes.data.simulatedStatus}`
        );
      }
    );

    // 9. Confirmation replay lock
    await runCheck(
      9,
      "Confirmation replay lock rejects reused confirmation_id",
      async () => {
        assert(
          happyPathConfirmationId && happyPathDishId,
          "Missing confirmation_id or dishId from check 8"
        );

        // Re-populate cart with the exact same item so placeOrder reaches confirmation validation
        const reAdd = await callToolParsed(vegClient, "add_to_cart", {
          dishId: happyPathDishId,
          quantity: 1,
        });
        assert(!reAdd.isError, `re-add failed: ${reAdd.errorMessage}`);

        const replayRes = await callToolParsed(vegClient, "place_order", {
          confirmation_id: happyPathConfirmationId,
        });
        assert(
          replayRes.isError &&
            replayRes.errorCode === "CONFIRMATION_ALREADY_USED",
          `Expected CONFIRMATION_ALREADY_USED, got isError=${replayRes.isError} code=${replayRes.errorCode}`
        );
      }
    );

    // 10. High-value lock (> ₹2,000) using isolated jain + dairy-allergic token
    await runCheck(
      10,
      "High-value lock (> ₹2,000) requires acknowledge_high_value: true",
      async () => {
        const searchRes = await callToolParsed(
          jainClient,
          "search_restaurants",
          {
            openOnly: true,
            limit: 50,
          }
        );
        assert(!searchRes.isError, searchRes.errorMessage ?? "search failed");
        const candidates = (searchRes.data.restaurants ??
          []) as RestaurantSummary[];

        let safeHighValDish: DishSummary | null = null;
        for (const r of candidates) {
          const menuRes = await callToolParsed(jainClient, "get_menu", {
            restaurantId: r.id,
            filterSafe: true,
          });
          if (menuRes.isError) continue;
          const dishes = (menuRes.data.dishes ?? []) as DishSummary[];
          const picked = dishes.find((d) => d.safeForUser && d.price > 0);
          if (picked) {
            safeHighValDish = picked;
            break;
          }
        }
        assert(
          safeHighValDish,
          "Could not locate a safe dish for jain + dairy-allergic user"
        );

        const qty = Math.ceil(2050 / safeHighValDish.price);
        const addRes = await callToolParsed(jainClient, "add_to_cart", {
          dishId: safeHighValDish.id,
          quantity: qty,
        });
        assert(!addRes.isError, `add_to_cart failed: ${addRes.errorMessage}`);

        const previewRes = await callToolParsed(jainClient, "preview_order", {});
        assert(
          !previewRes.isError,
          `preview_order failed: ${previewRes.errorMessage}`
        );
        const total = Number(previewRes.data.totalAmount ?? previewRes.data.total);
        const confirmationId = String(previewRes.data.confirmation_id ?? "");
        assert(total > 2000, `Expected cart total > ₹2,000, got ₹${total}`);
        assert(
          previewRes.data.requiresHighValueAck === true ||
            previewRes.data.requires_high_value_ack === true,
          "Expected requiresHighValueAck: true in preview_order"
        );

        const blockedRes = await callToolParsed(jainClient, "place_order", {
          confirmation_id: confirmationId,
        });
        assert(
          blockedRes.isError &&
            blockedRes.errorCode === "HIGH_VALUE_ACK_REQUIRED",
          `Expected HIGH_VALUE_ACK_REQUIRED without flag, got isError=${blockedRes.isError} code=${blockedRes.errorCode}`
        );

        const okRes = await callToolParsed(jainClient, "place_order", {
          confirmation_id: confirmationId,
          acknowledge_high_value: true,
        });
        assert(
          !okRes.isError,
          `place_order with acknowledge_high_value: true failed: ${okRes.errorMessage}`
        );
        const orderId = okRes.data.id;
        assert(
          typeof orderId === "string" && orderId.length > 0,
          "High-value place_order did not return order id"
        );

        // Clean up test order
        const cancelRes = await callToolParsed(jainClient, "cancel_order", {
          orderId,
        });
        assert(
          !cancelRes.isError,
          `Cleanup cancel_order failed: ${cancelRes.errorMessage}`
        );
      }
    );
  } finally {
    await vegConn?.close();
    await jainConn?.close();
  }

  printSummary(results);
  const allPassed = results.length === 10 && results.every((r) => r.passed);
  process.exit(allPassed ? 0 : 1);
}

main().catch((err) => {
  console.error("Eval script failed unexpectedly:", err);
  process.exit(1);
});
