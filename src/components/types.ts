export type Diet = "veg" | "jain" | "eggetarian" | "nonveg";

export interface UserProfile {
  diet: Diet;
  allergens: string[];
  city: string;
  budget: number;
}

export interface GenieSession {
  token: string;
  profile: UserProfile;
  createdAt: string;
}

export interface ToolTrace {
  toolCallId: string;
  toolName: string;
  args: unknown;
  status: "pending" | "success" | "error";
  result?: unknown;
  errorCode?: string;
  errorMessage?: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  traces: ToolTrace[];
  isStreaming?: boolean;
  error?: string;
}

export interface RestaurantSummary {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description?: string;
  rating: number;
  openHours?: string;
  isOpen: boolean;
  priceBand?: string;
}

export interface CartItem {
  dishId: string;
  name: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  notes: string | null;
  vegType: string;
  jainFriendly: boolean;
  allergens: string[];
  prepMinutes: number;
}

export interface CartData {
  cartId?: string;
  restaurant: RestaurantSummary | null;
  items: CartItem[];
  subtotal: number;
  deliveryFee: number;
  totalAmount: number;
  cartHash: string | null;
  requiresHighValueAck: boolean;
  etaMinutes: number;
}

export interface PreviewState {
  confirmationId: string;
  expiresAt?: string;
  requiresHighValueAck: boolean;
  highValueThreshold?: number;
  totalAmount?: number;
  etaMinutes?: number;
}

export const ORDER_LIFECYCLE = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
] as const;

export type OrderLifecycleStep = (typeof ORDER_LIFECYCLE)[number];
export type SimulatedOrderStatus = OrderLifecycleStep | "CANCELLED";

export interface OrderTrackItem {
  id?: string;
  dishId: string;
  dishName: string;
  unitPrice: number;
  quantity: number;
  notes?: string | null;
}

export interface OrderTrackData {
  id: string;
  status: string;
  simulatedStatus: SimulatedOrderStatus;
  subtotal: number;
  deliveryFee: number;
  totalAmount: number;
  etaMinutes: number;
  remainingEtaMinutes: number;
  timeline: Array<{
    step: OrderLifecycleStep;
    completed: boolean;
    current: boolean;
  }>;
  items: OrderTrackItem[];
  restaurant: RestaurantSummary | null;
  createdAt?: string;
  cancelledAt?: string | null;
}
