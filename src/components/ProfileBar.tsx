"use client";

import { useState, type FormEvent } from "react";
import {
  Flame,
  IndianRupee,
  Loader2,
  MapPin,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  UserPlus,
} from "lucide-react";
import type { Diet, GenieSession, UserProfile } from "@/components/types";

const DIET_OPTIONS: Array<{ value: Diet; label: string; badge: string }> = [
  { value: "jain", label: "Jain", badge: "bg-emerald-100 text-emerald-800 border-emerald-200" },
  { value: "veg", label: "Veg", badge: "bg-green-100 text-green-800 border-green-200" },
  { value: "eggetarian", label: "Eggetarian", badge: "bg-amber-100 text-amber-800 border-amber-200" },
  { value: "nonveg", label: "Non-Veg", badge: "bg-rose-100 text-rose-800 border-rose-200" },
];

const QUICK_ALLERGENS = ["peanut", "dairy", "gluten", "nut", "shellfish", "soy", "egg"];

interface ProfileBarProps {
  session: GenieSession | null;
  onStartSession: (profile: UserProfile) => Promise<void>;
  onResetSession: () => void;
  isCreating: boolean;
  error: string | null;
}

export function ProfileBar({
  session,
  onStartSession,
  onResetSession,
  isCreating,
  error,
}: ProfileBarProps) {
  const [city, setCity] = useState(session?.profile.city ?? "Bengaluru");
  const [diet, setDiet] = useState<Diet>(session?.profile.diet ?? "veg");
  const [allergenInput, setAllergenInput] = useState(
    session?.profile.allergens.join(", ") ?? ""
  );
  const [budget, setBudget] = useState(
    String(session?.profile.budget ?? 800)
  );
  const [showEditor, setShowEditor] = useState(!session);

  const selectedAllergens = allergenInput
    .split(",")
    .map((a) => a.trim().toLowerCase())
    .filter(Boolean);

  const toggleAllergen = (allergen: string) => {
    const next = selectedAllergens.includes(allergen)
      ? selectedAllergens.filter((a) => a !== allergen)
      : [...selectedAllergens, allergen];
    setAllergenInput(next.join(", "));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const numericBudget = Math.max(50, Math.round(Number(budget) || 500));
    await onStartSession({
      city: city.trim() || "Bengaluru",
      diet,
      allergens: selectedAllergens,
      budget: numericBudget,
    });
    setShowEditor(false);
  };

  const dietMeta = DIET_OPTIONS.find((d) => d.value === session?.profile.diet);

  return (
    <header className="sticky top-0 z-20 border-b border-stone-200/80 bg-[#FFFDF9]/95 backdrop-blur-sm">
      <div className="mx-auto max-w-[1600px] px-4 py-3 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#E85D2A] to-[#C84317] text-white shadow-sm">
              <Flame className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <h1 className="text-base font-bold tracking-tight text-stone-900">
                  Twiggy Genie
                </h1>
                <span className="inline-flex items-center gap-1 rounded-full bg-orange-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-orange-700 ring-1 ring-orange-200/80">
                  <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                  MCP Agent
                </span>
              </div>
              <p className="text-[11px] text-stone-500">
                Guardrail-enforced food ordering over Streamable HTTP MCP
              </p>
            </div>
          </div>

          {session && !showEditor ? (
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex flex-wrap items-center gap-1.5 rounded-full border border-stone-200 bg-stone-50/90 px-3 py-1.5 text-xs text-stone-700">
                <span className="inline-flex items-center gap-1 font-medium text-stone-900">
                  <MapPin className="h-3.5 w-3.5 text-orange-600" aria-hidden="true" />
                  {session.profile.city}
                </span>
                <span className="text-stone-300">•</span>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold capitalize ${
                    dietMeta?.badge ?? "bg-stone-100 text-stone-700 border-stone-200"
                  }`}
                >
                  {session.profile.diet}
                </span>
                <span className="text-stone-300">•</span>
                <span className="inline-flex items-center gap-0.5 font-medium">
                  <IndianRupee className="h-3 w-3 text-stone-500" aria-hidden="true" />
                  {session.profile.budget}
                </span>
                {session.profile.allergens.length > 0 && (
                  <>
                    <span className="text-stone-300">•</span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-medium text-red-700 ring-1 ring-red-200/80">
                      <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                      No {session.profile.allergens.join(", ")}
                    </span>
                  </>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  setCity(session.profile.city);
                  setDiet(session.profile.diet);
                  setAllergenInput(session.profile.allergens.join(", "));
                  setBudget(String(session.profile.budget));
                  setShowEditor(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 transition hover:border-orange-300 hover:bg-orange-50 hover:text-orange-800"
              >
                <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                New User
              </button>

              <button
                type="button"
                onClick={() => {
                  onResetSession();
                  setShowEditor(true);
                }}
                title="Clear current session token and start fresh"
                className="inline-flex items-center gap-1 rounded-full border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-500 transition hover:border-red-200 hover:bg-red-50 hover:text-red-700"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Reset</span>
              </button>
            </div>
          ) : (
            session && (
              <button
                type="button"
                onClick={() => setShowEditor(false)}
                className="rounded-full border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-600 transition hover:bg-stone-100"
              >
                Cancel
              </button>
            )
          )}
        </div>

        {(!session || showEditor) && (
          <form
            onSubmit={handleSubmit}
            className="mt-3 rounded-2xl border border-orange-200/70 bg-gradient-to-r from-orange-50/70 via-amber-50/40 to-stone-50 p-3.5 shadow-xs"
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12 lg:items-end">
              <div className="lg:col-span-3">
                <label
                  htmlFor="profile-city"
                  className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-stone-600"
                >
                  City
                </label>
                <input
                  id="profile-city"
                  type="text"
                  required
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="Bengaluru"
                  className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20"
                />
              </div>

              <div className="lg:col-span-3">
                <label
                  htmlFor="profile-diet"
                  className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-stone-600"
                >
                  Diet Preference
                </label>
                <select
                  id="profile-diet"
                  value={diet}
                  onChange={(e) => setDiet(e.target.value as Diet)}
                  className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20"
                >
                  {DIET_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="lg:col-span-2">
                <label
                  htmlFor="profile-budget"
                  className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-stone-600"
                >
                  Budget (₹)
                </label>
                <input
                  id="profile-budget"
                  type="number"
                  min={50}
                  step={50}
                  required
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20"
                />
              </div>

              <div className="lg:col-span-2">
                <label
                  htmlFor="profile-allergens"
                  className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-stone-600"
                >
                  Allergens
                </label>
                <input
                  id="profile-allergens"
                  type="text"
                  value={allergenInput}
                  onChange={(e) => setAllergenInput(e.target.value)}
                  placeholder="peanut, dairy"
                  className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20"
                />
              </div>

              <div className="lg:col-span-2">
                <button
                  type="submit"
                  disabled={isCreating}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#E05A2B] px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-[#C84A1E] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isCreating ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      Creating…
                    </>
                  ) : session ? (
                    <>
                      <UserPlus className="h-4 w-4" aria-hidden="true" />
                      Start Isolated User
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" aria-hidden="true" />
                      Start Session
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-medium text-stone-500">
                Quick allergens:
              </span>
              {QUICK_ALLERGENS.map((item) => {
                const active = selectedAllergens.includes(item);
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => toggleAllergen(item)}
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium capitalize transition ${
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

            {error && (
              <p
                role="alert"
                className="mt-2 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700"
              >
                {error}
              </p>
            )}
          </form>
        )}
      </div>
    </header>
  );
}
