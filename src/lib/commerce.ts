import { and, asc, desc, eq, ilike, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  cartItems,
  carts,
  confirmations,
  dishes,
  orderItems,
  orders,
  restaurants,
  type Dish,
  type Restaurant,
  type User,
} from "@/db/schema";
import type { Diet } from "@/lib/auth";
import {
  CONFIRMATION_TTL_MS,
  HIGH_VALUE_THRESHOLD,
  GuardrailError,
  assertDietAllowed,
  assertDishAvailable,
  assertNoAllergens,
  assertRestaurantOpen,
  assertValidConfirmation,
  computeCartHash,
  findAllergenMatches,
  isDishAllowedForDiet,
  sanitizeCatalogText,
} from "@/lib/guardrails";

const FLAT_DELIVERY_FEE = 40;
const DEFAULT_TRAVEL_MINUTES = 15;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const ORDER_LIFECYCLE = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
] as const;

export type SimulatedOrderStatus =
  | (typeof ORDER_LIFECYCLE)[number]
  | "CANCELLED";

export function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function estimateTravelMinutes(
  restaurant: { lat: number; lng: number },
  userCoords?: { lat?: number; lng?: number }
): number {
  if (
    userCoords?.lat === undefined ||
    userCoords?.lng === undefined ||
    !Number.isFinite(userCoords.lat) ||
    !Number.isFinite(userCoords.lng)
  ) {
    return DEFAULT_TRAVEL_MINUTES;
  }
  const km = haversineKm(
    restaurant.lat,
    restaurant.lng,
    userCoords.lat,
    userCoords.lng
  );
  return Math.max(5, Math.round(km * 4));
}

export function simulateOrderStatus(
  order: {
    status: string;
    createdAt: Date;
    cancelledAt?: Date | null;
    etaMinutes: number;
  },
  now = new Date()
): SimulatedOrderStatus {
  if (order.status === "cancelled" || order.cancelledAt) {
    return "CANCELLED";
  }

  const elapsedMinutes = Math.max(
    0,
    (now.getTime() - order.createdAt.getTime()) / 60_000
  );
  const totalEta = Math.max(10, order.etaMinutes);
  const progress = elapsedMinutes / totalEta;

  if (progress >= 1) return "DELIVERED";
  if (progress >= 0.7) return "OUT_FOR_DELIVERY";
  if (progress >= 0.3) return "PREPARING";
  if (progress >= 0.1) return "ACCEPTED";
  return "PLACED";
}

function formatRestaurant(r: Restaurant) {
  return {
    id: r.id,
    name: r.name,
    city: r.city,
    cuisine: r.cuisine,
    description: sanitizeCatalogText(r.description),
    lat: r.lat,
    lng: r.lng,
    rating: r.rating,
    openHours: r.openHours,
    isOpen: r.isOpen,
    priceBand: r.priceBand,
  };
}

export interface SearchRestaurantsParams {
  city?: string;
  query?: string;
  cuisine?: string;
  diet?: Diet;
  maxPrice?: number;
  minRating?: number;
  maxEta?: number;
  userLat?: number;
  userLng?: number;
  openOnly?: boolean;
  limit?: number;
}

export async function searchRestaurants(params: SearchRestaurantsParams) {
  const conditions = [];
  if (params.city) {
    conditions.push(ilike(restaurants.city, params.city.trim()));
  }
  if (params.cuisine) {
    conditions.push(ilike(restaurants.cuisine, `%${params.cuisine.trim()}%`));
  }
  if (params.minRating !== undefined) {
    conditions.push(sql`${restaurants.rating} >= ${params.minRating}`);
  }
  if (params.openOnly) {
    conditions.push(eq(restaurants.isOpen, true));
  }

  const candidateRestaurants = await db
    .select()
    .from(restaurants)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(restaurants.rating), asc(restaurants.name));

  if (candidateRestaurants.length === 0) {
    return [];
  }

  const ids = candidateRestaurants.map((r) => r.id);
  const dishRows = await db
    .select()
    .from(dishes)
    .where(inArray(dishes.restaurantId, ids));

  const dishesByRestaurant = new Map<string, Dish[]>();
  for (const dish of dishRows) {
    const list = dishesByRestaurant.get(dish.restaurantId);
    if (list) {
      list.push(dish);
    } else {
      dishesByRestaurant.set(dish.restaurantId, [dish]);
    }
  }

  const limit = Math.min(Math.max(params.limit ?? 20, 1), 100);
  const queryLower = params.query?.trim().toLowerCase() ?? "";
  const results = [];

  for (const r of candidateRestaurants) {
    const allDishes = dishesByRestaurant.get(r.id) ?? [];
    const matchingDishes = allDishes.filter((d) => {
      if (params.diet && !isDishAllowedForDiet(params.diet, d)) return false;
      if (params.maxPrice !== undefined && d.price > params.maxPrice)
        return false;
      return true;
    });

    if (queryLower) {
      const restaurantMatchesQuery =
        r.name.toLowerCase().includes(queryLower) ||
        r.cuisine.toLowerCase().includes(queryLower);
      const dishMatchesQuery = matchingDishes.some((d) =>
        d.name.toLowerCase().includes(queryLower)
      );
      if (!restaurantMatchesQuery && !dishMatchesQuery) {
        continue;
      }
    }

    if (
      (params.diet || params.maxPrice !== undefined) &&
      matchingDishes.length === 0
    ) {
      continue;
    }

    const prepSource = matchingDishes.length > 0 ? matchingDishes : allDishes;
    const minPrepMinutes =
      prepSource.length > 0
        ? Math.min(...prepSource.map((d) => d.prepMinutes))
        : 20;
    const minDishPrice =
      prepSource.length > 0
        ? Math.min(...prepSource.map((d) => d.price))
        : null;
    const travelMinutes = estimateTravelMinutes(r, {
      lat: params.userLat,
      lng: params.userLng,
    });
    const estimatedEtaMinutes = minPrepMinutes + travelMinutes;

    if (params.maxEta !== undefined && estimatedEtaMinutes > params.maxEta) {
      continue;
    }

    results.push({
      ...formatRestaurant(r),
      minDishPrice,
      prepTimeMin: minPrepMinutes,
      travelMinutes,
      estimatedEtaMinutes,
      matchingDishCount: matchingDishes.length,
    });

    if (results.length >= limit) break;
  }

  return results;
}

export async function getMenu(
  restaurantId: string,
  options?: { user?: User; filterSafe?: boolean }
) {
  const [restaurant] = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.id, restaurantId))
    .limit(1);

  if (!restaurant) {
    throw new GuardrailError(
      "RESTAURANT_NOT_FOUND",
      `Restaurant "${restaurantId}" not found.`,
      404,
      { restaurantId }
    );
  }

  const dishRows = await db
    .select()
    .from(dishes)
    .where(eq(dishes.restaurantId, restaurantId))
    .orderBy(asc(dishes.id));

  const user = options?.user;
  const formattedDishes = dishRows
    .map((d) => {
      const dietAllowed = user ? isDishAllowedForDiet(user.diet, d) : true;
      const allergenMatches = user
        ? findAllergenMatches(user.allergens, {
            name: d.name,
            allergens: d.allergens,
          })
        : [];

      return {
        id: d.id,
        restaurantId: d.restaurantId,
        name: d.name,
        vegType: d.vegType,
        jainFriendly: d.jainFriendly,
        spiceLevel: d.spiceLevel,
        allergens: d.allergens,
        price: d.price,
        prepMinutes: d.prepMinutes,
        rating: d.rating,
        dietAllowed,
        allergenMatches,
        safeForUser: dietAllowed && allergenMatches.length === 0,
      };
    })
    .filter((d) => (options?.filterSafe ? d.safeForUser : true));

  return {
    restaurant: formatRestaurant(restaurant),
    dishes: formattedDishes,
  };
}

async function getOrCreateCart(userId: string) {
  const [existing] = await db
    .select()
    .from(carts)
    .where(eq(carts.userId, userId))
    .limit(1);

  if (existing) return existing;

  const [created] = await db
    .insert(carts)
    .values({ userId })
    .onConflictDoNothing()
    .returning();

  if (created) return created;

  const [refetched] = await db
    .select()
    .from(carts)
    .where(eq(carts.userId, userId))
    .limit(1);

  return refetched;
}

export async function viewCart(
  user: User,
  userCoords?: { lat?: number; lng?: number }
) {
  const cart = await getOrCreateCart(user.id);
  const rows = await db
    .select({
      itemId: cartItems.id,
      dishId: dishes.id,
      name: dishes.name,
      unitPrice: dishes.price,
      quantity: cartItems.quantity,
      notes: cartItems.notes,
      vegType: dishes.vegType,
      jainFriendly: dishes.jainFriendly,
      allergens: dishes.allergens,
      prepMinutes: dishes.prepMinutes,
      restaurantId: dishes.restaurantId,
    })
    .from(cartItems)
    .innerJoin(dishes, eq(cartItems.dishId, dishes.id))
    .where(eq(cartItems.cartId, cart.id))
    .orderBy(asc(dishes.id));

  if (rows.length === 0) {
    return {
      cartId: cart.id,
      restaurant: null,
      items: [],
      subtotal: 0,
      deliveryFee: 0,
      totalAmount: 0,
      cartHash: null,
      requiresHighValueAck: false,
      etaMinutes: 0,
    };
  }

  const restaurantId = cart.restaurantId ?? rows[0].restaurantId;
  const [restaurant] = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.id, restaurantId))
    .limit(1);

  const items = rows.map((row) => ({
    dishId: row.dishId,
    name: row.name,
    unitPrice: row.unitPrice,
    quantity: row.quantity,
    lineTotal: row.unitPrice * row.quantity,
    notes: row.notes,
    vegType: row.vegType,
    jainFriendly: row.jainFriendly,
    allergens: row.allergens,
    prepMinutes: row.prepMinutes,
  }));

  const subtotal = items.reduce((sum, item) => sum + item.lineTotal, 0);
  const deliveryFee = FLAT_DELIVERY_FEE;
  const totalAmount = subtotal + deliveryFee;
  const maxPrepMinutes = Math.max(...items.map((item) => item.prepMinutes));
  const travelMinutes = restaurant
    ? estimateTravelMinutes(restaurant, userCoords)
    : DEFAULT_TRAVEL_MINUTES;

  const cartHash = computeCartHash({
    restaurantId,
    items: items.map((item) => ({
      dishId: item.dishId,
      quantity: item.quantity,
      notes: item.notes,
    })),
  });

  return {
    cartId: cart.id,
    restaurant: restaurant ? formatRestaurant(restaurant) : null,
    items,
    subtotal,
    deliveryFee,
    totalAmount,
    cartHash,
    requiresHighValueAck: totalAmount > HIGH_VALUE_THRESHOLD,
    etaMinutes: maxPrepMinutes + travelMinutes,
  };
}

export async function addToCart(
  user: User,
  input: { dishId: string; quantity?: number; notes?: string | null }
) {
  const quantity = Math.max(1, Math.floor(input.quantity ?? 1));

  const [dishRow] = await db
    .select()
    .from(dishes)
    .where(eq(dishes.id, input.dishId))
    .limit(1);

  assertDishAvailable(dishRow, input.dishId);

  const [restaurant] = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.id, dishRow.restaurantId))
    .limit(1);

  if (!restaurant) {
    throw new GuardrailError(
      "DISH_UNAVAILABLE",
      `Restaurant for dish "${input.dishId}" not found.`,
      404
    );
  }

  assertRestaurantOpen(restaurant);
  assertDietAllowed(user.diet, dishRow);
  assertNoAllergens(user.allergens, {
    id: dishRow.id,
    name: dishRow.name,
    allergens: dishRow.allergens,
  });

  const cart = await getOrCreateCart(user.id);
  if (cart.restaurantId && cart.restaurantId !== restaurant.id) {
    throw new GuardrailError(
      "CROSS_RESTAURANT_CART",
      `Your cart currently contains items from restaurant "${cart.restaurantId}". Clear it before adding items from "${restaurant.id}".`,
      409,
      {
        currentRestaurantId: cart.restaurantId,
        requestedRestaurantId: restaurant.id,
      }
    );
  }

  await db.transaction(async (tx) => {
    await tx
      .update(carts)
      .set({ restaurantId: restaurant.id, updatedAt: new Date() })
      .where(eq(carts.id, cart.id));

    await tx
      .insert(cartItems)
      .values({
        cartId: cart.id,
        dishId: dishRow.id,
        quantity,
        notes: input.notes?.trim() || null,
      })
      .onConflictDoUpdate({
        target: [cartItems.cartId, cartItems.dishId],
        set: {
          quantity: sql`${cartItems.quantity} + ${quantity}`,
          notes:
            input.notes !== undefined
              ? input.notes?.trim() || null
              : sql`${cartItems.notes}`,
        },
      });
  });

  return viewCart(user);
}

export async function updateCartItem(
  user: User,
  input: { dishId: string; quantity: number; notes?: string | null }
) {
  const quantity = Math.floor(input.quantity);
  if (quantity <= 0) {
    return removeCartItem(user, input.dishId);
  }

  const cart = await getOrCreateCart(user.id);
  const [existing] = await db
    .select()
    .from(cartItems)
    .where(
      and(eq(cartItems.cartId, cart.id), eq(cartItems.dishId, input.dishId))
    )
    .limit(1);

  if (!existing) {
    throw new GuardrailError(
      "DISH_UNAVAILABLE",
      `Dish "${input.dishId}" is not in your cart.`,
      404,
      { dishId: input.dishId }
    );
  }

  await db
    .update(cartItems)
    .set({
      quantity,
      ...(input.notes !== undefined
        ? { notes: input.notes?.trim() || null }
        : {}),
    })
    .where(eq(cartItems.id, existing.id));

  await db
    .update(carts)
    .set({ updatedAt: new Date() })
    .where(eq(carts.id, cart.id));

  return viewCart(user);
}

export async function removeCartItem(user: User, dishId: string) {
  const cart = await getOrCreateCart(user.id);

  await db.transaction(async (tx) => {
    await tx
      .delete(cartItems)
      .where(and(eq(cartItems.cartId, cart.id), eq(cartItems.dishId, dishId)));

    const remaining = await tx
      .select({ id: cartItems.id })
      .from(cartItems)
      .where(eq(cartItems.cartId, cart.id))
      .limit(1);

    await tx
      .update(carts)
      .set({
        restaurantId: remaining.length === 0 ? null : cart.restaurantId,
        updatedAt: new Date(),
      })
      .where(eq(carts.id, cart.id));
  });

  return viewCart(user);
}

export async function previewOrder(
  user: User,
  options?: { userLat?: number; userLng?: number }
) {
  const cartView = await viewCart(user, {
    lat: options?.userLat,
    lng: options?.userLng,
  });

  if (cartView.items.length === 0 || !cartView.restaurant || !cartView.cartHash) {
    throw new GuardrailError(
      "EMPTY_CART",
      "Your cart is empty. Add items before previewing an order.",
      400
    );
  }

  assertRestaurantOpen(cartView.restaurant);
  for (const item of cartView.items) {
    assertDietAllowed(user.diet, {
      id: item.dishId,
      name: item.name,
      vegType: item.vegType,
      jainFriendly: item.jainFriendly,
    });
    assertNoAllergens(user.allergens, {
      id: item.dishId,
      name: item.name,
      allergens: item.allergens,
    });
  }

  const expiresAt = new Date(Date.now() + CONFIRMATION_TTL_MS);
  const [confirmation] = await db
    .insert(confirmations)
    .values({
      userId: user.id,
      cartHash: cartView.cartHash,
      totalAmount: cartView.totalAmount,
      requiresHighValueAck: cartView.requiresHighValueAck,
      expiresAt,
    })
    .returning();

  return {
    confirmation_id: confirmation.id,
    expires_at: confirmation.expiresAt.toISOString(),
    requires_high_value_ack: confirmation.requiresHighValueAck,
    high_value_threshold: HIGH_VALUE_THRESHOLD,
    cart_hash: confirmation.cartHash,
    restaurant: cartView.restaurant,
    items: cartView.items,
    subtotal: cartView.subtotal,
    deliveryFee: cartView.deliveryFee,
    totalAmount: cartView.totalAmount,
    etaMinutes: cartView.etaMinutes,
  };
}

export async function placeOrder(
  user: User,
  input: {
    confirmationId?: string | null;
    acknowledgeHighValue?: boolean;
    deliveryAddress?: string;
    userLat?: number;
    userLng?: number;
  }
) {
  return db.transaction(async (tx) => {
    const [cart] = await tx
      .select()
      .from(carts)
      .where(eq(carts.userId, user.id))
      .limit(1);

    if (!cart) {
      throw new GuardrailError("EMPTY_CART", "Your cart is empty.", 400);
    }

    const rows = await tx
      .select({
        cartItemId: cartItems.id,
        dishId: dishes.id,
        name: dishes.name,
        unitPrice: dishes.price,
        quantity: cartItems.quantity,
        notes: cartItems.notes,
        vegType: dishes.vegType,
        jainFriendly: dishes.jainFriendly,
        allergens: dishes.allergens,
        prepMinutes: dishes.prepMinutes,
        restaurantId: dishes.restaurantId,
      })
      .from(cartItems)
      .innerJoin(dishes, eq(cartItems.dishId, dishes.id))
      .where(eq(cartItems.cartId, cart.id))
      .orderBy(asc(dishes.id));

    if (rows.length === 0) {
      throw new GuardrailError("EMPTY_CART", "Your cart is empty.", 400);
    }

    const restaurantId = cart.restaurantId ?? rows[0].restaurantId;
    const [restaurant] = await tx
      .select()
      .from(restaurants)
      .where(eq(restaurants.id, restaurantId))
      .limit(1);

    if (!restaurant) {
      throw new GuardrailError(
        "RESTAURANT_CLOSED",
        "Restaurant is unavailable.",
        422
      );
    }

    assertRestaurantOpen(restaurant);

    for (const row of rows) {
      assertDietAllowed(user.diet, {
        id: row.dishId,
        name: row.name,
        vegType: row.vegType,
        jainFriendly: row.jainFriendly,
      });
      assertNoAllergens(user.allergens, {
        id: row.dishId,
        name: row.name,
        allergens: row.allergens,
      });
    }

    const subtotal = rows.reduce((sum, r) => sum + r.unitPrice * r.quantity, 0);
    const deliveryFee = FLAT_DELIVERY_FEE;
    const totalAmount = subtotal + deliveryFee;
    const maxPrepMinutes = Math.max(...rows.map((r) => r.prepMinutes));
    const travelMinutes = estimateTravelMinutes(restaurant, {
      lat: input.userLat,
      lng: input.userLng,
    });
    const etaMinutes = maxPrepMinutes + travelMinutes;

    const currentCartHash = computeCartHash({
      restaurantId,
      items: rows.map((r) => ({
        dishId: r.dishId,
        quantity: r.quantity,
        notes: r.notes,
      })),
    });

    const confirmationId = input.confirmationId?.trim() || null;
    let confirmationRow = null;
    if (confirmationId && UUID_REGEX.test(confirmationId)) {
      const [found] = await tx
        .select()
        .from(confirmations)
        .where(eq(confirmations.id, confirmationId))
        .limit(1);
      confirmationRow = found ?? null;
    }

    assertValidConfirmation({
      confirmationId,
      confirmation: confirmationRow,
      userId: user.id,
      currentCartHash,
      totalAmount,
      acknowledgeHighValue: input.acknowledgeHighValue,
    });

    const [consumed] = await tx
      .update(confirmations)
      .set({ usedAt: new Date() })
      .where(
        and(
          eq(confirmations.id, confirmationRow!.id),
          isNull(confirmations.usedAt)
        )
      )
      .returning({ id: confirmations.id });

    if (!consumed) {
      throw new GuardrailError(
        "CONFIRMATION_ALREADY_USED",
        "The provided confirmation_id has already been used.",
        409
      );
    }

    const [order] = await tx
      .insert(orders)
      .values({
        userId: user.id,
        restaurantId,
        confirmationId: confirmationRow!.id,
        status: "placed",
        subtotal,
        deliveryFee,
        totalAmount,
        etaMinutes,
        deliveryAddress: input.deliveryAddress?.trim() || null,
        acknowledgedHighValue: input.acknowledgeHighValue === true,
      })
      .returning();

    const insertedItems = await tx
      .insert(orderItems)
      .values(
        rows.map((r) => ({
          orderId: order.id,
          dishId: r.dishId,
          dishName: r.name,
          unitPrice: r.unitPrice,
          quantity: r.quantity,
          notes: r.notes,
        }))
      )
      .returning();

    await tx.delete(cartItems).where(eq(cartItems.cartId, cart.id));
    await tx
      .update(carts)
      .set({ restaurantId: null, updatedAt: new Date() })
      .where(eq(carts.id, cart.id));

    return {
      ...order,
      simulatedStatus: simulateOrderStatus(order),
      items: insertedItems,
      restaurant: formatRestaurant(restaurant),
    };
  });
}

export async function listOrders(user: User) {
  const rows = await db
    .select()
    .from(orders)
    .where(eq(orders.userId, user.id))
    .orderBy(desc(orders.createdAt));

  if (rows.length === 0) return [];

  const orderIds = rows.map((o) => o.id);
  const restaurantIds = Array.from(new Set(rows.map((o) => o.restaurantId)));

  const [allItems, restaurantRows] = await Promise.all([
    db.select().from(orderItems).where(inArray(orderItems.orderId, orderIds)),
    db
      .select({ id: restaurants.id, name: restaurants.name })
      .from(restaurants)
      .where(inArray(restaurants.id, restaurantIds)),
  ]);

  const restaurantNames = new Map(restaurantRows.map((r) => [r.id, r.name]));
  const itemsByOrder = new Map<string, typeof allItems>();
  for (const item of allItems) {
    const existing = itemsByOrder.get(item.orderId) ?? [];
    existing.push(item);
    itemsByOrder.set(item.orderId, existing);
  }

  return rows.map((order) => ({
    ...order,
    restaurantName: restaurantNames.get(order.restaurantId) ?? order.restaurantId,
    simulatedStatus: simulateOrderStatus(order),
    items: itemsByOrder.get(order.id) ?? [],
  }));
}

export async function trackOrder(user: User, orderId: string, now = new Date()) {
  if (!UUID_REGEX.test(orderId)) {
    throw new GuardrailError("ORDER_NOT_FOUND", "Order not found.", 404, {
      orderId,
    });
  }

  const [order] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.userId, user.id)))
    .limit(1);

  if (!order) {
    throw new GuardrailError("ORDER_NOT_FOUND", "Order not found.", 404, {
      orderId,
    });
  }

  const items = await db
    .select()
    .from(orderItems)
    .where(eq(orderItems.orderId, order.id));

  const [restaurant] = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.id, order.restaurantId))
    .limit(1);

  const simulatedStatus = simulateOrderStatus(order, now);
  const currentStepIndex =
    simulatedStatus === "CANCELLED"
      ? -1
      : ORDER_LIFECYCLE.indexOf(simulatedStatus);

  const elapsedMinutes = Math.max(
    0,
    Math.floor((now.getTime() - order.createdAt.getTime()) / 60_000)
  );
  const remainingEtaMinutes =
    simulatedStatus === "DELIVERED" || simulatedStatus === "CANCELLED"
      ? 0
      : Math.max(1, order.etaMinutes - elapsedMinutes);

  return {
    ...order,
    simulatedStatus,
    remainingEtaMinutes,
    timeline: ORDER_LIFECYCLE.map((step, index) => ({
      step,
      completed: currentStepIndex >= index,
      current: currentStepIndex === index,
    })),
    items,
    restaurant: restaurant ? formatRestaurant(restaurant) : null,
  };
}

export async function cancelOrder(user: User, orderId: string) {
  if (!UUID_REGEX.test(orderId)) {
    throw new GuardrailError("ORDER_NOT_FOUND", "Order not found.", 404, {
      orderId,
    });
  }

  const [order] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.userId, user.id)))
    .limit(1);

  if (!order) {
    throw new GuardrailError("ORDER_NOT_FOUND", "Order not found.", 404, {
      orderId,
    });
  }

  const simulatedStatus = simulateOrderStatus(order);
  if (
    simulatedStatus === "OUT_FOR_DELIVERY" ||
    simulatedStatus === "DELIVERED" ||
    simulatedStatus === "CANCELLED"
  ) {
    throw new GuardrailError(
      "ORDER_NOT_CANCELLABLE",
      `Order cannot be cancelled in status "${simulatedStatus}".`,
      409,
      { orderId, status: simulatedStatus }
    );
  }

  const now = new Date();
  const [updated] = await db
    .update(orders)
    .set({
      status: "cancelled",
      cancelledAt: now,
      updatedAt: now,
    })
    .where(and(eq(orders.id, order.id), eq(orders.userId, user.id)))
    .returning();

  return {
    ...updated,
    simulatedStatus: "CANCELLED" as SimulatedOrderStatus,
  };
}
