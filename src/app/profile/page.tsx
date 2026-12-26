"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Check,
  Copy,
  Flame,
  KeyRound,
  Loader2,
  LogOut,
  Receipt,
  Save,
  ShieldCheck,
} from "lucide-react";
import type { Diet } from "@/components/types";
import { CitySelect } from "@/components/CitySelect";

const DIET_CHOICES: Array<{ value: Diet; label: string }> = [
  { value: "veg", label: "Veg" },
  { value: "nonveg", label: "Non-Veg" },
  { value: "jain", label: "Jain" },
];

const QUICK_ALLERGENS = [
  "peanut",
  "dairy",
  "gluten",
  "nut",
  "shellfish",
  "soy",
  "egg",
];

interface ProfileUser {
  id: string;
  email: string | null;
  name: string | null;
  address: string;
  diet: Diet;
  allergens: string[];
  city: string | null;
  budget: number | null;
}

interface OrderHistoryItem {
  dishName: string;
  quantity: number;
}

interface OrderHistoryEntry {
  id: string;
  restaurantId: string;
  restaurantName?: string;
  status: string;
  simulatedStatus?: string;
  totalAmount: number;
  createdAt: string;
  items?: OrderHistoryItem[];
}

function getStatusBadgeClasses(status: string): string {
  switch (status.toUpperCase()) {
    case "DELIVERED":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "CANCELLED":
      return "bg-red-50 text-red-700 border-red-200";
    case "OUT_FOR_DELIVERY":
      return "bg-blue-50 text-blue-700 border-blue-200";
    case "PREPARING":
    case "ACCEPTED":
    case "PLACED":
    default:
      return "bg-orange-50 text-orange-700 border-orange-200";
  }
}

function formatOrderDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function ProfilePage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("Bengaluru");
  const [diet, setDiet] = useState<Diet>("veg");
  const [selectedAllergens, setSelectedAllergens] = useState<string[]>([]);
  const [customAllergen, setCustomAllergen] = useState("");
  const [budget, setBudget] = useState("800");

  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [generatingToken, setGeneratingToken] = useState(false);
  const [mintedToken, setMintedToken] = useState<string | null>(null);
  const [tokenError, setTokenError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const [loggingOut, setLoggingOut] = useState(false);

  const [orders, setOrders] = useState<OrderHistoryEntry[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [ordersError, setOrdersError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch("/api/profile", { cache: "no-store" });
        if (res.status === 401) {
          router.replace("/login");
          return;
        }
        if (!res.ok) {
          throw new Error("Could not load profile.");
        }
        const data = (await res.json()) as { user: ProfileUser };
        if (!active) return;
        const u = data.user;
        setEmail(u.email);
        setName(u.name ?? "");
        setAddress(u.address ?? "");
        setCity(u.city || "Bengaluru");
        setDiet(u.diet);
        const known = u.allergens.filter((a) => QUICK_ALLERGENS.includes(a));
        const custom = u.allergens.filter((a) => !QUICK_ALLERGENS.includes(a));
        setSelectedAllergens(known);
        setCustomAllergen(custom.join(", "));
        setBudget(String(u.budget ?? 800));

        // Fetch order history
        try {
          const ordersRes = await fetch("/api/orders", { cache: "no-store" });
          if (ordersRes.ok) {
            const ordersData = (await ordersRes.json()) as {
              orders?: OrderHistoryEntry[];
            };
            if (active && Array.isArray(ordersData.orders)) {
              setOrders(ordersData.orders);
            }
          } else if (active) {
            setOrdersError("Could not load order history.");
          }
        } catch {
          if (active) setOrdersError("Could not load order history.");
        } finally {
          if (active) setOrdersLoading(false);
        }
      } catch (err) {
        if (active) {
          setSaveError(
            err instanceof Error ? err.message : "Failed to load profile."
          );
          setOrdersLoading(false);
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [router]);

  const toggleAllergen = (item: string) => {
    setSelectedAllergens((prev) =>
      prev.includes(item) ? prev.filter((a) => a !== item) : [...prev, item]
    );
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaveMessage(null);
    setSaveError(null);
    setSaving(true);

    const extra = customAllergen
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    const allergens = Array.from(new Set([...selectedAllergens, ...extra]));
    const parsedBudget = Math.max(0, Math.round(Number(budget) || 0));

    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          address: address.trim(),
          city,
          diet,
          allergens,
          budget: parsedBudget,
        }),
      });

      if (res.status === 401) {
        router.replace("/login");
        return;
      }

      const data = (await res.json().catch(() => ({}))) as {
        user?: ProfileUser;
        error?: string;
      };
      if (!res.ok) {
        setSaveError(data.error || "Failed to save profile.");
        return;
      }

      setSaveMessage("Profile saved. Guardrails will use your updated settings.");
    } catch {
      setSaveError("Network error while saving profile.");
    } finally {
      setSaving(false);
    }
  };

  const handleGenerateToken = async () => {
    setGeneratingToken(true);
    setTokenError(null);
    setCopied(false);
    try {
      const res = await fetch("/api/profile/token", {
        method: "POST",
      });
      if (res.status === 401) {
        router.replace("/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as {
        token?: string;
        error?: string;
      };
      if (!res.ok || !data.token) {
        setTokenError(data.error || "Failed to generate token.");
        return;
      }
      setMintedToken(data.token);
    } catch {
      setTokenError("Network error while generating Bearer token.");
    } finally {
      setGeneratingToken(false);
    }
  };

  const handleCopy = async () => {
    if (!mintedToken) return;
    try {
      await navigator.clipboard.writeText(mintedToken);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setTokenError("Could not copy automatically. Please select and copy the token.");
    }
  };

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      router.push("/login");
      router.refresh();
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-stone-900">
      <header className="sticky top-0 z-20 border-b border-stone-200/80 bg-[#FFFDF9]/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#E85D2A] to-[#C84317] text-white shadow-sm">
              <Flame className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight text-stone-900">
                Profile &amp; Settings
              </h1>
              <p className="text-[11px] text-stone-500">
                {email || "Manage dining preferences and MCP access"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/app"
              className="inline-flex items-center gap-1.5 rounded-full border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 transition hover:border-orange-300 hover:bg-orange-50 hover:text-orange-800"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Back to Chat
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              className="inline-flex items-center gap-1.5 rounded-full border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-600 transition hover:border-red-200 hover:bg-red-50 hover:text-red-700 disabled:opacity-60"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Log Out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-5 px-4 py-6 sm:px-6">
        {loading ? (
          <div className="flex items-center justify-center rounded-2xl border border-stone-200/80 bg-[#FFFDF9] p-12 text-sm text-stone-500">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#E05A2B]" aria-hidden="true" />
            Loading profile…
          </div>
        ) : (
          <>
            <form
              onSubmit={handleSave}
              className="rounded-2xl border border-stone-200/80 bg-[#FFFDF9] p-6 shadow-sm"
            >
              <div className="mb-5 flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-[#E05A2B]" aria-hidden="true" />
                <div>
                  <h2 className="text-base font-semibold text-stone-900">
                    Dining &amp; Guardrail Preferences
                  </h2>
                  <p className="text-xs text-stone-500">
                    Enforced automatically on every MCP tool call and Genie chat.
                  </p>
                </div>
              </div>

              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="profile-name"
                      className="mb-1 block text-xs font-semibold uppercase tracking-wide text-stone-600"
                    >
                      Name
                    </label>
                    <input
                      id="profile-name"
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="profile-budget"
                      className="mb-1 block text-xs font-semibold uppercase tracking-wide text-stone-600"
                    >
                      Default Budget (₹)
                    </label>
                    <input
                      id="profile-budget"
                      type="number"
                      min={0}
                      step={50}
                      required
                      value={budget}
                      onChange={(e) => setBudget(e.target.value)}
                      className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="profile-city"
                      className="mb-1 block text-xs font-semibold uppercase tracking-wide text-stone-600"
                    >
                      City / Location
                    </label>
                    <CitySelect
                      id="profile-city"
                      value={city}
                      onChange={setCity}
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="profile-address"
                      className="mb-1 block text-xs font-semibold uppercase tracking-wide text-stone-600"
                    >
                      Street Address
                    </label>
                    <input
                      id="profile-address"
                      type="text"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="12th Main, Indiranagar"
                      className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20"
                    />
                  </div>
                </div>

                <div>
                  <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-stone-600">
                    Diet Preference
                  </span>
                  <div className="grid grid-cols-3 gap-2">
                    {DIET_CHOICES.map((opt) => {
                      const active = diet === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setDiet(opt.value)}
                          className={`rounded-xl border px-3 py-2 text-sm font-medium transition ${
                            active
                              ? "border-[#E05A2B] bg-orange-50 text-orange-800 ring-1 ring-orange-300"
                              : "border-stone-200 bg-white text-stone-700 hover:border-stone-300 hover:bg-stone-50"
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-stone-600">
                    Allergens
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_ALLERGENS.map((item) => {
                      const active = selectedAllergens.includes(item);
                      return (
                        <button
                          key={item}
                          type="button"
                          onClick={() => toggleAllergen(item)}
                          className={`rounded-full px-2.5 py-1 text-xs font-medium capitalize transition ${
                            active
                              ? "bg-red-600 text-white shadow-xs"
                              : "border border-stone-200 bg-white text-stone-600 hover:border-red-300 hover:text-red-700"
                          }`}
                        >
                          {active ? `✕ ${item}` : `+ ${item}`}
                        </button>
                      );
                    })}
                  </div>
                  <input
                    type="text"
                    value={customAllergen}
                    onChange={(e) => setCustomAllergen(e.target.value)}
                    placeholder="Other allergens (comma separated)"
                    className="mt-2 w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs text-stone-900 placeholder:text-stone-400 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20"
                  />
                </div>

                {saveError && (
                  <p
                    role="alert"
                    className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700"
                  >
                    {saveError}
                  </p>
                )}

                {saveMessage && (
                  <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
                    {saveMessage}
                  </p>
                )}

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#E05A2B] px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-[#C84A1E] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {saving ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        Saving…
                      </>
                    ) : (
                      <>
                        <Save className="h-4 w-4" aria-hidden="true" />
                        Save Changes
                      </>
                    )}
                  </button>
                </div>
              </div>
            </form>

            <section className="rounded-2xl border border-stone-200/80 bg-[#FFFDF9] p-6 shadow-sm">
              <div className="mb-4 flex items-center gap-2">
                <KeyRound className="h-5 w-5 text-[#E05A2B]" aria-hidden="true" />
                <div>
                  <h2 className="text-base font-semibold text-stone-900">
                    MCP Access Token
                  </h2>
                  <p className="text-xs text-stone-500">
                    Generate a personal Bearer token for Cursor, Claude Desktop, or
                    MCP Inspector. Only its SHA-256 hash is stored.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleGenerateToken}
                disabled={generatingToken}
                className="inline-flex items-center gap-2 rounded-xl border border-orange-300 bg-orange-50 px-4 py-2 text-sm font-semibold text-orange-800 transition hover:bg-orange-100 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {generatingToken ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Generating…
                  </>
                ) : (
                  <>
                    <KeyRound className="h-4 w-4" aria-hidden="true" />
                    Generate Bearer Token
                  </>
                )}
              </button>

              {tokenError && (
                <p
                  role="alert"
                  className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700"
                >
                  {tokenError}
                </p>
              )}

              {mintedToken && (
                <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/70 p-4">
                  <p className="mb-2 text-xs font-semibold text-amber-900">
                    Copy this token now — it will not be shown again:
                  </p>
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <code className="block flex-1 overflow-x-auto rounded-lg border border-amber-200 bg-white px-3 py-2 font-mono text-xs text-stone-900 select-all">
                      {mintedToken}
                    </code>
                    <button
                      type="button"
                      onClick={handleCopy}
                      className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-stone-900 px-3 py-2 text-xs font-semibold text-white transition hover:bg-stone-800"
                    >
                      {copied ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          Copy
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </section>

            <section className="rounded-2xl border border-stone-200/80 bg-[#FFFDF9] p-6 shadow-sm">
              <div className="mb-4 flex items-center gap-2">
                <Receipt className="h-5 w-5 text-[#E05A2B]" aria-hidden="true" />
                <div>
                  <h2 className="text-base font-semibold text-stone-900">
                    Order History
                  </h2>
                  <p className="text-xs text-stone-500">
                    Your past orders placed via Genie or MCP.
                  </p>
                </div>
              </div>

              {ordersLoading ? (
                <div className="flex items-center gap-2 py-4 text-xs text-stone-500">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#E05A2B]" aria-hidden="true" />
                  Loading orders…
                </div>
              ) : ordersError ? (
                <p
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700"
                >
                  {ordersError}
                </p>
              ) : orders.length === 0 ? (
                <div className="rounded-xl border border-dashed border-stone-200 bg-white px-4 py-6 text-center">
                  <p className="text-sm text-stone-600">
                    No orders yet — start chatting with Genie to place your first
                    order.
                  </p>
                  <Link
                    href="/app"
                    className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-[#E05A2B] px-4 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#C84A1E]"
                  >
                    Go to Genie Chat
                  </Link>
                </div>
              ) : (
                <ul className="space-y-3">
                  {orders.map((order) => {
                    const statusLabel = (
                      order.simulatedStatus || order.status
                    ).toUpperCase();
                    const itemSummary =
                      order.items && order.items.length > 0
                        ? order.items
                            .map((i) => `${i.quantity}x ${i.dishName}`)
                            .join(", ")
                        : "Order items";

                    return (
                      <li
                        key={order.id}
                        className="rounded-xl border border-stone-200/80 bg-white p-4 shadow-2xs"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <h3 className="text-sm font-semibold text-stone-900">
                              {order.restaurantName || order.restaurantId}
                            </h3>
                            <p className="mt-0.5 text-[11px] text-stone-500">
                              {formatOrderDate(order.createdAt)}
                            </p>
                          </div>
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${getStatusBadgeClasses(
                              statusLabel
                            )}`}
                          >
                            {statusLabel.replace(/_/g, " ")}
                          </span>
                        </div>

                        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-2.5 text-xs">
                          <span className="text-stone-700">{itemSummary}</span>
                          <span className="font-semibold text-stone-900">
                            ₹{order.totalAmount}
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
