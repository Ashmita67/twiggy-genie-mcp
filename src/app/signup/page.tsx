"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Flame, Loader2, Sparkles } from "lucide-react";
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

export default function SignupPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("Bengaluru");
  const [diet, setDiet] = useState<"veg" | "nonveg" | "jain">("veg");
  const [selectedAllergens, setSelectedAllergens] = useState<string[]>([]);
  const [customAllergen, setCustomAllergen] = useState("");
  const [budget, setBudget] = useState("800");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleAllergen = (item: string) => {
    setSelectedAllergens((prev) =>
      prev.includes(item) ? prev.filter((a) => a !== item) : [...prev, item]
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (password.length < 8) {
      setError("Password must be at least 8 characters long.");
      return;
    }

    const extra = customAllergen
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    const allergens = Array.from(new Set([...selectedAllergens, ...extra]));
    const parsedBudget = Math.max(0, Math.round(Number(budget) || 0));

    setIsSubmitting(true);
    try {
      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          password,
          address: address.trim(),
          city,
          diet,
          allergens,
          budget: parsedBudget,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        details?: Record<string, string[]>;
      };

      if (!res.ok) {
        const firstDetail = data.details
          ? Object.values(data.details).flat()[0]
          : undefined;
        setError(firstDetail || data.error || "Could not create account.");
        return;
      }

      router.push("/app");
      router.refresh();
    } catch {
      setError("Network error while creating your account. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#FAF7F2] px-4 py-10 text-stone-900">
      <div className="w-full max-w-lg">
        <div className="mb-4">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-500 transition hover:text-stone-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to Home
          </Link>
        </div>

        <div className="mb-6 flex flex-col items-center text-center">
          <Link
            href="/"
            className="group flex flex-col items-center text-center"
          >
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#E85D2A] to-[#C84317] text-white shadow-sm transition group-hover:scale-[1.03]">
              <Flame className="h-6 w-6" aria-hidden="true" />
            </div>
            <div className="flex items-center gap-1.5">
              <h1 className="text-2xl font-bold tracking-tight text-stone-900">
                Twiggy Genie
              </h1>
              <span className="inline-flex items-center gap-1 rounded-full bg-orange-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-orange-700 ring-1 ring-orange-200/80">
                <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                MCP
              </span>
            </div>
          </Link>
          <p className="mt-1 text-sm text-stone-500">
            Create your account with guardrail-enforced dining preferences
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-stone-200/80 bg-[#FFFDF9] p-6 shadow-sm sm:p-7"
        >
          <h2 className="mb-5 text-lg font-semibold text-stone-900">
            Sign up
          </h2>

          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="signup-name"
                  className="mb-1 block text-xs font-semibold uppercase tracking-wide text-stone-600"
                >
                  Name
                </label>
                <input
                  id="signup-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Aarav Sharma"
                  className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20"
                />
              </div>

              <div>
                <label
                  htmlFor="signup-budget"
                  className="mb-1 block text-xs font-semibold uppercase tracking-wide text-stone-600"
                >
                  Default Budget (₹)
                </label>
                <input
                  id="signup-budget"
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
              <label
                htmlFor="signup-email"
                className="mb-1 block text-xs font-semibold uppercase tracking-wide text-stone-600"
              >
                Email
              </label>
              <input
                id="signup-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20"
              />
            </div>

            <div>
              <label
                htmlFor="signup-password"
                className="mb-1 block text-xs font-semibold uppercase tracking-wide text-stone-600"
              >
                Password
              </label>
              <input
                id="signup-password"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 8 characters"
                className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="signup-city"
                  className="mb-1 block text-xs font-semibold uppercase tracking-wide text-stone-600"
                >
                  City / Location
                </label>
                <CitySelect id="signup-city" value={city} onChange={setCity} />
              </div>

              <div>
                <label
                  htmlFor="signup-address"
                  className="mb-1 block text-xs font-semibold uppercase tracking-wide text-stone-600"
                >
                  Street Address
                </label>
                <input
                  id="signup-address"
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
              disabled={isSubmitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#E05A2B] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#C84A1E] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Creating account…
                </>
              ) : (
                "Create Account"
              )}
            </button>
          </div>

          <p className="mt-5 text-center text-xs text-stone-500">
            Already have an account?{" "}
            <Link
              href="/login"
              className="font-semibold text-[#E05A2B] hover:text-[#C84A1E] hover:underline"
            >
              Log in
            </Link>
          </p>
        </form>
      </div>
    </div>
  );
}
