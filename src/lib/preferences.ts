import { and, desc, eq, inArray, ne } from "drizzle-orm";
import { db } from "@/db";
import { orderItems, orders, restaurants } from "@/db/schema";

export interface RecentOrderEntry {
  id: string;
  date: string;
  restaurantId: string;
  restaurantName: string;
  items: Array<{ dishName: string; quantity: number }>;
  totalAmount: number;
  status: string;
}

export interface RankedRestaurant {
  id: string;
  name: string;
  orderCount: number;
}

export interface RankedDish {
  name: string;
  restaurantId: string;
  restaurantName: string;
  count: number;
}

export interface UsualOrderSummary {
  topRestaurant: {
    id: string;
    name: string;
    orderCount: number;
  };
  topDish: {
    name: string;
    restaurantName: string;
    totalQuantity: number;
  };
  lastOrder: {
    id: string;
    restaurantName: string;
    items: Array<{ dishName: string; quantity: number }>;
    totalAmount: number;
    createdAt: string;
  };
  recentOrders: RecentOrderEntry[];
  topRestaurants: RankedRestaurant[];
  topDishes: RankedDish[];
  orderCount: number;
}

export async function getUserOrderMemory(
  userId: string
): Promise<UsualOrderSummary | null> {
  const recentOrderRows = await db
    .select({
      id: orders.id,
      restaurantId: orders.restaurantId,
      restaurantName: restaurants.name,
      totalAmount: orders.totalAmount,
      status: orders.status,
      createdAt: orders.createdAt,
    })
    .from(orders)
    .innerJoin(restaurants, eq(orders.restaurantId, restaurants.id))
    .where(and(eq(orders.userId, userId), ne(orders.status, "cancelled")))
    .orderBy(desc(orders.createdAt))
    .limit(5);

  if (recentOrderRows.length === 0) {
    return null;
  }

  const orderIds = recentOrderRows.map((o) => o.id);
  const items = await db
    .select({
      orderId: orderItems.orderId,
      dishName: orderItems.dishName,
      quantity: orderItems.quantity,
    })
    .from(orderItems)
    .where(inArray(orderItems.orderId, orderIds));

  const itemsByOrder = new Map<
    string,
    Array<{ dishName: string; quantity: number }>
  >();
  for (const item of items) {
    const existing = itemsByOrder.get(item.orderId) ?? [];
    existing.push({ dishName: item.dishName, quantity: item.quantity });
    itemsByOrder.set(item.orderId, existing);
  }

  const recentOrders: RecentOrderEntry[] = recentOrderRows.map((order) => ({
    id: order.id,
    date: order.createdAt.toISOString(),
    restaurantId: order.restaurantId,
    restaurantName: order.restaurantName,
    items: itemsByOrder.get(order.id) ?? [],
    totalAmount: order.totalAmount,
    status: order.status,
  }));

  // Rank restaurants by order count (ties keep most-recent-first order)
  const restaurantCounts = new Map<string, RankedRestaurant>();
  for (const order of recentOrderRows) {
    const prev = restaurantCounts.get(order.restaurantId);
    if (prev) {
      prev.orderCount += 1;
    } else {
      restaurantCounts.set(order.restaurantId, {
        id: order.restaurantId,
        name: order.restaurantName,
        orderCount: 1,
      });
    }
  }
  const topRestaurants = Array.from(restaurantCounts.values()).sort(
    (a, b) => b.orderCount - a.orderCount
  );

  // Rank dishes by total quantity ordered (ties keep most-recent-first order)
  const dishCounts = new Map<string, RankedDish>();
  for (const order of recentOrderRows) {
    const list = itemsByOrder.get(order.id) ?? [];
    for (const item of list) {
      const key = `${item.dishName.toLowerCase()}::${order.restaurantName.toLowerCase()}`;
      const prev = dishCounts.get(key);
      if (prev) {
        prev.count += item.quantity;
      } else {
        dishCounts.set(key, {
          name: item.dishName,
          restaurantId: order.restaurantId,
          restaurantName: order.restaurantName,
          count: item.quantity,
        });
      }
    }
  }
  const topDishes = Array.from(dishCounts.values()).sort(
    (a, b) => b.count - a.count
  );

  const latest = recentOrderRows[0];
  const latestItems = itemsByOrder.get(latest.id) ?? [];
  const topRestaurant = topRestaurants[0];
  const topDishEntry = topDishes[0];

  return {
    topRestaurant,
    topDish: {
      name: topDishEntry?.name ?? "",
      restaurantName: topDishEntry?.restaurantName ?? latest.restaurantName,
      totalQuantity: topDishEntry?.count ?? 0,
    },
    lastOrder: {
      id: latest.id,
      restaurantName: latest.restaurantName,
      items: latestItems,
      totalAmount: latest.totalAmount,
      createdAt: latest.createdAt.toISOString(),
    },
    recentOrders,
    topRestaurants,
    topDishes,
    orderCount: recentOrderRows.length,
  };
}

function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function formatOrderHistoryForPrompt(memory: UsualOrderSummary): string {
  if (memory.recentOrders.length === 0) {
    return "";
  }

  const lines: string[] = [
    "",
    "**Recent Order History (last 5 orders):**",
  ];

  for (const order of memory.recentOrders) {
    const itemsSummary =
      order.items.length > 0
        ? order.items.map((i) => `${i.quantity}x ${i.dishName}`).join(", ")
        : "items unavailable";
    lines.push(
      `- ${order.restaurantName} (ID: ${order.restaurantId}): ${itemsSummary} — ₹${order.totalAmount} (${formatShortDate(order.date)})`
    );
  }

  if (memory.topRestaurants.length > 0) {
    lines.push("", "**Preferred Restaurants:**");
    for (const r of memory.topRestaurants) {
      lines.push(
        `- ${r.name} (ID: ${r.id}) (${r.orderCount} order${r.orderCount === 1 ? "" : "s"})`
      );
    }
  }

  if (memory.topDishes.length > 0) {
    lines.push("", "**Frequently Ordered Dishes:**");
    for (const d of memory.topDishes) {
      lines.push(
        `- ${d.name} from ${d.restaurantName} (ID: ${d.restaurantId}) (${d.count} ordered)`
      );
    }
  }

  lines.push(
    "",
    '- Use this naturally to answer questions about past orders or suggest a reorder (e.g., "Want to reorder your usual dish?").',
    "- Always still look up live availability via MCP tools and require explicit user approval for add_to_cart, preview_order, and place_order."
  );

  return lines.join("\n");
}
