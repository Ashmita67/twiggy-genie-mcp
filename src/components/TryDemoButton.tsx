"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Loader2, Play, Sparkles, X } from "lucide-react";
import { CitySelect } from "@/components/CitySelect";

const DIET_CHOICES = [
  { value: "veg", label: "Veg" },
  { value: "nonveg", label: "Non-Veg" },
  { value: "jain", label: "Jain" },
] as const;

const QUICK_ALLERGENS = [
  "peanut",
  "dairy",
  "gluten",
  "nut",
  "shellfish",
  "soy",
  "egg",
];

interface TryDemoButtonProps {
  className?: string;
}

export function TryDemoButton({ className }: TryDemoButtonProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [city, setCity] = useState("Bengaluru");
  const [diet, setDiet] = useState<"veg" | "nonveg" | "jain">("veg");
  const [selectedAllergens, setSelectedAllergens] = useState<string[]>([]);
  const [customAllergen, setCustomAllergen] = useState("");
  const [budget, setBudget] = useState("800");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleAllergen = (item: string) => {
    setSelectedAllergens((prev) =>
      prev.includes(item) ? prev.filter((a) => a !== item) : [...prev, item]
    );
  };

  const handleLaunch = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const extra = customAllergen
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    const allergens = Array.from(new Set([...selectedAllergens, ...extra]));
    const parsedBudget = Math.max(0, Math.round(Number(budget) || 0));

    try {
      const res = await fetch("/api/auth/demo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          city,
          diet,
          allergens,
          budget: parsedBudget,
        }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error || "Could not start demo.");
        return;
      }
      router.push("/app");
      router.refresh();
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
        className={
          className ??
          "inline-flex items-center justify-center gap-2 rounded-xl border border-orange-200 bg-orange-50 px-5 py-2.5 text-sm font-semibold text-orange-800 transition hover:border-orange-300 hover:bg-orange-100"
        }
      >
        <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
        Try Demo
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/40 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="customize-demo-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !loading) setOpen(false);
          }}
        >
          <form
            onSubmit={handleLaunch}
            className="w-full max-w-md rounded-2xl border border-stone-200 bg-[#FFFDF9] p-6 text-left shadow-xl"
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-orange-700">
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                  Instant Sandbox
                </div>
                <h2
                  id="customize-demo-title"
                  className="mt-0.5 text-lg font-bold text-stone-900"
                >
                  Customize Demo
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                disabled={loading}
                aria-label="Close modal"
                className="rounded-lg p-1.5 text-stone-400 transition hover:bg-stone-100 hover:text-stone-700"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="demo-city"
                    className="mb-1 block text-xs font-semibold uppercase tracking-wide text-stone-600"
                  >
                    City / Location
                  </label>
                  <CitySelect id="demo-city" value={city} onChange={setCity} />
                </div>

                <div>
                  <label
                    htmlFor="demo-budget"
                    className="mb-1 block text-xs font-semibold uppercase tracking-wide text-stone-600"
                  >
                    Default Budget (₹)
                  </label>
                  <input
                    id="demo-budget"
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
                            ? "border-[#ea580c] bg-orange-50 text-orange-800 ring-1 ring-orange-300"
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
                  placeholder="Other allergens (optional, comma separated)"
                  className="mt-2 w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs text-stone-900 placeholder:text-stone-400 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20"
                />
              </div>

              {error && (
                <p
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700"
                >
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={loading}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#ea580c] px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-[#c2410c] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Launching demo…
                  </>
                ) : (
                  <>
                    Launch Demo
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
