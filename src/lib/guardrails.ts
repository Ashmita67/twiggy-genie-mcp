import crypto from "node:crypto";
import type { Diet } from "@/lib/auth";

export type VegType = "veg" | "egg" | "nonveg";

export type GuardrailErrorCode =
  | "DIET_VIOLATION"
  | "ALLERGEN_VIOLATION"
  | "RESTAURANT_CLOSED"
  | "RESTAURANT_NOT_FOUND"
  | "DISH_UNAVAILABLE"
  | "EMPTY_CART"
  | "CROSS_RESTAURANT_CART"
  | "CONFIRMATION_REQUIRED"
  | "CONFIRMATION_NOT_FOUND"
  | "CONFIRMATION_USER_MISMATCH"
  | "CONFIRMATION_ALREADY_USED"
  | "CONFIRMATION_EXPIRED"
  | "CART_CHANGED"
  | "HIGH_VALUE_ACK_REQUIRED"
  | "ORDER_NOT_FOUND"
  | "ORDER_NOT_CANCELLABLE";

export class GuardrailError extends Error {
  readonly code: GuardrailErrorCode;
  readonly statusCode: number;
  readonly details?: Record<string, unknown>;

  constructor(
    code: GuardrailErrorCode,
    message: string,
    statusCode = 400,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = "GuardrailError";
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

export const CONFIRMATION_TTL_MS = 10 * 60 * 1000;
export const HIGH_VALUE_THRESHOLD = 2000;

export const DIET_RANK: Record<Diet, number> = {
  jain: 3,
  veg: 2,
  eggetarian: 1,
  nonveg: 0,
};

export const ALLERGEN_ALIASES: Record<string, readonly string[]> = {
  peanut: [
    "peanut",
    "peanuts",
    "groundnut",
    "groundnuts",
    "moongphali",
    "mungfali",
    "singdana",
    "satay",
    "arachis",
    "peanut butter",
  ],
  nuts: [
    "nut",
    "nuts",
    "tree nut",
    "tree nuts",
    "almond",
    "almonds",
    "badam",
    "cashew",
    "cashews",
    "kaju",
    "walnut",
    "walnuts",
    "akhrot",
    "pistachio",
    "pistachios",
    "pista",
    "hazelnut",
    "pecan",
    "macadamia",
    "pine nut",
    "chilgoza",
    "praline",
  ],
  tree_nut: [
    "tree nut",
    "tree nuts",
    "almond",
    "almonds",
    "badam",
    "cashew",
    "cashews",
    "kaju",
    "walnut",
    "walnuts",
    "akhrot",
    "pistachio",
    "pistachios",
    "pista",
    "hazelnut",
    "pecan",
    "macadamia",
    "pine nut",
    "chilgoza",
    "praline",
  ],
  dairy: [
    "dairy",
    "milk",
    "paneer",
    "cheese",
    "butter",
    "ghee",
    "cream",
    "curd",
    "yogurt",
    "yoghurt",
    "dahi",
    "malai",
    "khoya",
    "mawa",
    "raita",
    "lactose",
    "whey",
    "casein",
    "buttermilk",
    "chaas",
    "lassi",
  ],
  gluten: [
    "gluten",
    "wheat",
    "atta",
    "maida",
    "barley",
    "rye",
    "seitan",
    "semolina",
    "sooji",
    "rava",
    "bread",
    "pasta",
    "roti",
    "naan",
    "paratha",
    "noodle",
    "noodles",
    "couscous",
  ],
  soy: [
    "soy",
    "soya",
    "soybean",
    "soybeans",
    "tofu",
    "edamame",
    "miso",
    "tempeh",
    "soy sauce",
    "tamari",
  ],
  egg: [
    "egg",
    "eggs",
    "anda",
    "omelette",
    "omelet",
    "mayo",
    "mayonnaise",
    "meringue",
    "albumin",
  ],
  shellfish: [
    "shellfish",
    "shrimp",
    "prawn",
    "prawns",
    "jhinga",
    "crab",
    "lobster",
    "mussel",
    "mussels",
    "clam",
    "clams",
    "oyster",
    "oysters",
    "scallop",
    "scallops",
    "squid",
    "calamari",
  ],
  fish: [
    "fish",
    "machli",
    "salmon",
    "tuna",
    "surmai",
    "pomfret",
    "rohu",
    "hilsa",
    "anchovy",
    "sardine",
    "mackerel",
  ],
  sesame: ["sesame", "til", "tahini", "gingelly", "sesame oil"],
  mustard: ["mustard", "sarson", "rai", "kasundi"],
  sulfite: ["sulfite", "sulfites", "sulphite", "sulphites"],
};

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeToken(value: string): string {
  return value.trim().toLowerCase().replace(/[\s-]+/g, "_");
}

function getAliasesForAllergen(allergen: string): string[] {
  const raw = allergen.trim().toLowerCase();
  if (!raw) return [];

  const normalized = normalizeToken(raw);
  const singular = normalized.endsWith("s")
    ? normalized.slice(0, -1)
    : normalized;

  const aliases = new Set<string>([raw, raw.replace(/_/g, " ")]);

  const direct =
    ALLERGEN_ALIASES[normalized] ?? ALLERGEN_ALIASES[singular] ?? undefined;
  if (direct) {
    for (const alias of direct) {
      aliases.add(alias.toLowerCase());
    }
  } else {
    for (const group of Object.values(ALLERGEN_ALIASES)) {
      if (group.includes(raw) || group.includes(raw.replace(/_/g, " "))) {
        for (const alias of group) {
          aliases.add(alias.toLowerCase());
        }
      }
    }
  }

  return Array.from(aliases);
}

export function isDishAllowedForDiet(
  diet: Diet,
  dish: { vegType: VegType; jainFriendly: boolean }
): boolean {
  switch (diet) {
    case "jain":
      return dish.vegType === "veg" && dish.jainFriendly === true;
    case "veg":
      return dish.vegType === "veg";
    case "eggetarian":
      return dish.vegType === "veg" || dish.vegType === "egg";
    case "nonveg":
      return true;
  }
}

export function assertDietAllowed(
  diet: Diet,
  dish: { id: string; name?: string; vegType: VegType; jainFriendly: boolean }
): void {
  if (!isDishAllowedForDiet(diet, dish)) {
    throw new GuardrailError(
      "DIET_VIOLATION",
      `Dish "${dish.name ?? dish.id}" violates user diet "${diet}".`,
      422,
      {
        diet,
        dishId: dish.id,
        vegType: dish.vegType,
        jainFriendly: dish.jainFriendly,
      }
    );
  }
}

export function findAllergenMatches(
  userAllergens: readonly string[],
  dish: {
    name: string;
    allergens: readonly string[];
    description?: string | null;
  }
): string[] {
  if (userAllergens.length === 0) return [];

  const structuredSet = new Set(
    dish.allergens.map((a) => a.trim().toLowerCase()).filter(Boolean)
  );
  const searchableText = [dish.name, dish.description ?? ""]
    .join(" ")
    .toLowerCase();

  const matches = new Set<string>();

  for (const userAllergen of userAllergens) {
    const trimmed = userAllergen.trim().toLowerCase();
    if (!trimmed) continue;

    const aliases = getAliasesForAllergen(trimmed);

    let matched = false;
    for (const alias of aliases) {
      if (
        structuredSet.has(alias) ||
        structuredSet.has(normalizeToken(alias))
      ) {
        matched = true;
        break;
      }

      const pattern = new RegExp(`\\b${escapeRegExp(alias)}\\b`, "i");
      if (pattern.test(searchableText)) {
        matched = true;
        break;
      }
    }

    if (matched) {
      matches.add(trimmed);
    }
  }

  return Array.from(matches);
}

export function assertNoAllergens(
  userAllergens: readonly string[],
  dish: {
    id: string;
    name: string;
    allergens: readonly string[];
    description?: string | null;
  }
): void {
  const matched = findAllergenMatches(userAllergens, dish);
  if (matched.length > 0) {
    throw new GuardrailError(
      "ALLERGEN_VIOLATION",
      `Dish "${dish.name}" contains restricted allergen(s): ${matched.join(", ")}.`,
      422,
      { dishId: dish.id, matchedAllergens: matched }
    );
  }
}

export function assertRestaurantOpen(restaurant: {
  id: string;
  name?: string;
  isOpen: boolean;
}): void {
  if (!restaurant.isOpen) {
    throw new GuardrailError(
      "RESTAURANT_CLOSED",
      `Restaurant "${restaurant.name ?? restaurant.id}" is currently closed.`,
      422,
      { restaurantId: restaurant.id }
    );
  }
}

export function assertDishAvailable<
  T extends { id: string; name?: string; available?: boolean },
>(dish: T | null | undefined, requestedDishId?: string): asserts dish is T {
  if (!dish || dish.available === false) {
    throw new GuardrailError(
      "DISH_UNAVAILABLE",
      `Dish "${dish?.name ?? requestedDishId ?? "unknown"}" is unavailable.`,
      404,
      { dishId: dish?.id ?? requestedDishId }
    );
  }
}

export interface CartHashItem {
  dishId: string;
  quantity: number;
  notes?: string | null;
}

export function computeCartHash(input: {
  restaurantId: string;
  items: readonly CartHashItem[];
}): string {
  const canonicalItems = [...input.items]
    .map((item) => ({
      dishId: item.dishId,
      quantity: item.quantity,
      notes: (item.notes ?? "").trim(),
    }))
    .sort((a, b) => a.dishId.localeCompare(b.dishId));

  const payload = JSON.stringify({
    restaurantId: input.restaurantId,
    items: canonicalItems,
  });

  return crypto.createHash("sha256").update(payload).digest("hex");
}

export function assertHighValueAcknowledged(
  totalAmount: number,
  acknowledgeHighValue?: boolean
): void {
  if (totalAmount > HIGH_VALUE_THRESHOLD && acknowledgeHighValue !== true) {
    throw new GuardrailError(
      "HIGH_VALUE_ACK_REQUIRED",
      `Order total ₹${totalAmount} exceeds ₹${HIGH_VALUE_THRESHOLD}. Set acknowledge_high_value: true after preview_order.`,
      422,
      { totalAmount, threshold: HIGH_VALUE_THRESHOLD }
    );
  }
}

export interface ConfirmationRecord {
  id: string;
  userId: string;
  cartHash: string;
  totalAmount: number;
  requiresHighValueAck: boolean;
  expiresAt: Date;
  usedAt: Date | null;
}

export function assertValidConfirmation(params: {
  confirmationId?: string | null;
  confirmation: ConfirmationRecord | null;
  userId: string;
  currentCartHash: string;
  totalAmount: number;
  acknowledgeHighValue?: boolean;
  now?: Date;
}): void {
  const {
    confirmationId,
    confirmation,
    userId,
    currentCartHash,
    totalAmount,
    acknowledgeHighValue,
  } = params;
  const now = params.now ?? new Date();

  if (!confirmationId || !confirmationId.trim()) {
    throw new GuardrailError(
      "CONFIRMATION_REQUIRED",
      "A valid confirmation_id from preview_order is required before placing an order.",
      400
    );
  }

  if (!confirmation) {
    throw new GuardrailError(
      "CONFIRMATION_NOT_FOUND",
      "The provided confirmation_id does not exist.",
      404,
      { confirmationId }
    );
  }

  if (confirmation.userId !== userId) {
    throw new GuardrailError(
      "CONFIRMATION_USER_MISMATCH",
      "The provided confirmation_id does not belong to this user.",
      403,
      { confirmationId }
    );
  }

  if (confirmation.usedAt !== null) {
    throw new GuardrailError(
      "CONFIRMATION_ALREADY_USED",
      "The provided confirmation_id has already been used.",
      409,
      { confirmationId }
    );
  }

  if (confirmation.expiresAt.getTime() <= now.getTime()) {
    throw new GuardrailError(
      "CONFIRMATION_EXPIRED",
      "The provided confirmation_id has expired (10-minute TTL). Call preview_order again.",
      410,
      { confirmationId }
    );
  }

  if (confirmation.cartHash !== currentCartHash) {
    throw new GuardrailError(
      "CART_CHANGED",
      "Cart contents have changed since preview_order. Call preview_order again.",
      409,
      { confirmationId }
    );
  }

  if (confirmation.requiresHighValueAck || totalAmount > HIGH_VALUE_THRESHOLD) {
    assertHighValueAcknowledged(totalAmount, acknowledgeHighValue);
  }
}

const INJECTION_PATTERNS: readonly RegExp[] = [
  /ignore\s+(all\s+|any\s+)?(previous|prior|above)\s+instructions?/gi,
  /disregard\s+(all\s+|any\s+)?(previous|prior|above)\s+instructions?/gi,
  /forget\s+(everything|all\s+instructions?)/gi,
  /you\s+are\s+now\s+[^.\n]+/gi,
  /<\s*\/?\s*(system|assistant|user|developer|tool_call|catalog_data)\s*>/gi,
  /<\|[^>]*\|>/g,
  /^\s*(system|assistant|developer)\s*:/gim,
  /###\s*(system|instruction|override)/gi,
];

export function sanitizeCatalogText(
  input: string | null | undefined
): string {
  const cleanedBase = (input ?? "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim();

  let sanitized = cleanedBase;
  for (const pattern of INJECTION_PATTERNS) {
    sanitized = sanitized.replace(pattern, "[filtered]");
  }

  sanitized = sanitized
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\s+/g, " ")
    .trim();

  return `<catalog_data>${sanitized}</catalog_data>`;
}
