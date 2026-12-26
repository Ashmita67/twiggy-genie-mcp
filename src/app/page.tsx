import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Flame,
  History,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import { TryDemoButton } from "@/components/TryDemoButton";
import { getServerSessionUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

const HIGHLIGHTS = [
  {
    icon: Wrench,
    title: "8 Typed MCP Tools",
    description:
      "Streamable HTTP /mcp server ready for Cursor, Claude Desktop, and MCP Inspector.",
  },
  {
    icon: ShieldCheck,
    title: "Code-Enforced Guardrails",
    description:
      "Strict server-side checks for diet (veg/non-veg/Jain), allergens, budget, and replay-locked checkout confirmations.",
  },
  {
    icon: CheckCircle2,
    title: "Verified Reliability",
    description:
      "30/30 Passed (100%) · 0 Constraint Violations · 669 ms Avg Latency.",
  },
  {
    icon: History,
    title: "Order History & Memory",
    description:
      "Private accounts store past orders on /profile and feed your last 5 orders, top restaurants, and usual dishes straight into Genie's chat context.",
  },
] as const;

const STEPS = [
  {
    num: "1",
    title: "Set preferences",
    description: "Choose your diet, allergens, address, and budget once.",
  },
  {
    num: "2",
    title: "Chat or connect MCP",
    description: "Use the live Genie web agent or paste a Bearer token into /mcp.",
  },
  {
    num: "3",
    title: "Confirm & track live",
    description: "Preview itemized totals, lock confirmation, and track delivery.",
  },
] as const;

export default async function LandingPage() {
  const user = await getServerSessionUser();

  return (
    <div className="flex min-h-screen flex-col bg-[#FAF7F2] text-stone-900">
      {/* Header */}
      <header className="border-b border-[#541d2a] bg-[#7a2e40]">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3.5 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-[#E85D2A] to-[#C84317] text-white shadow-sm">
              <Flame className="h-4 w-4" aria-hidden="true" />
            </div>
            <span className="text-sm font-bold tracking-tight text-[#faf5f0]">
              Twiggy Genie
            </span>
          </Link>

          <nav className="flex items-center gap-2">
            {user ? (
              <Link
                href="/app"
                className="inline-flex items-center gap-1.5 rounded-full bg-[#ea580c] px-4 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#c2410c]"
              >
                Go to App
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="rounded-full px-3.5 py-1.5 text-xs font-medium text-[#faf5f0] transition hover:bg-[#541d2a] hover:text-white"
                >
                  Log In
                </Link>
                <Link
                  href="/signup"
                  className="rounded-full bg-[#ea580c] px-4 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#c2410c]"
                >
                  Sign Up
                </Link>
              </>
            )}
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-14 sm:px-6 sm:py-20">
        {/* Hero */}
        <section className="mx-auto max-w-5xl">
          <div className="mb-8 flex items-center gap-3.5">
            <img
              src="/twiggy-genie-logo.png"
              alt="Twiggy Genie"
              className="h-[66px] w-[66px] shrink-0 object-contain mix-blend-multiply"
            />
            <div>
              <p className="text-2xl font-bold tracking-tight text-neutral-900 md:text-3xl">
                Twiggy Genie
              </p>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#ea580c]">
                STREAMABLE HTTP MCP
              </p>
            </div>
          </div>

          <div className="mx-auto max-w-2xl text-center">
            <h1 className="text-3xl font-bold tracking-tight text-stone-900 md:text-4xl">
              Food ordering AI with{" "}
              <span className="bg-gradient-to-r from-indigo-600 via-purple-600 to-orange-500 bg-clip-text text-transparent">
                code-enforced guardrails
              </span>
            </h1>

            <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-stone-600 sm:text-base">
              Order safely through a live web chat agent or connect any MCP client
              to <code className="rounded bg-stone-200/70 px-1.5 py-0.5 font-mono text-[0.9em] text-stone-800">/mcp</code>.
            </p>

            {user && (
              <p className="mt-4 text-xs font-medium text-emerald-700">
                Signed in as {user.name || user.email}
              </p>
            )}

            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
              {user ? (
                <>
                  <Link
                    href="/app"
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#ea580c] px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-[#c2410c]"
                  >
                    Go to App
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                  <Link
                    href="/profile"
                    className="inline-flex items-center justify-center rounded-xl border border-stone-200 bg-white px-5 py-2.5 text-sm font-semibold text-stone-800 shadow-2xs transition hover:border-stone-300 hover:bg-stone-50"
                  >
                    Profile &amp; MCP Token
                  </Link>
                </>
              ) : (
                <>
                  <Link
                    href="/signup"
                    className="inline-flex items-center justify-center rounded-xl bg-[#ea580c] px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-[#c2410c]"
                  >
                    Sign Up
                  </Link>
                  <Link
                    href="/login"
                    className="inline-flex items-center justify-center rounded-xl border border-stone-200 bg-white px-5 py-2.5 text-sm font-semibold text-stone-800 shadow-2xs transition hover:border-stone-300 hover:bg-stone-50"
                  >
                    Log In
                  </Link>
                  <TryDemoButton />
                </>
              )}
            </div>

            {!user && (
              <p className="mx-auto mt-3 max-w-lg text-xs text-stone-500">
                Try Demo uses a shared sandbox. Sign up for your own private order
                history, persistent chat, and Genie preference memory.
              </p>
            )}
          </div>
        </section>

        {/* 4-Card Overview */}
        <section
          aria-label="Key capabilities"
          className="mt-14 grid grid-cols-1 gap-4 sm:mt-16 sm:grid-cols-2 lg:grid-cols-4"
        >
          {HIGHLIGHTS.map(({ icon: Icon, title, description }) => (
            <div
              key={title}
              className="rounded-2xl border border-stone-200/80 bg-white p-5 shadow-2xs"
            >
              <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-xl bg-orange-50 text-[#ea580c] ring-1 ring-orange-200/70">
                <Icon className="h-4 w-4" aria-hidden="true" />
              </div>
              <h2 className="text-sm font-semibold text-stone-900">{title}</h2>
              <p className="mt-1.5 text-xs leading-relaxed text-stone-600">
                {description}
              </p>
            </div>
          ))}
        </section>

        {/* How it works strip */}
        <section
          aria-label="How it works"
          className="mt-8 rounded-2xl border border-stone-200/80 bg-[#FFFDF9] p-5 shadow-2xs sm:p-6"
        >
          <p className="mb-4 text-[11px] font-semibold uppercase tracking-wider text-stone-500">
            How it works
          </p>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {STEPS.map((step) => (
              <div key={step.num} className="flex items-start gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-orange-100 text-xs font-bold text-[#ea580c]">
                  {step.num}
                </span>
                <div>
                  <h3 className="text-sm font-semibold text-stone-900">
                    {step.title}
                  </h3>
                  <p className="mt-0.5 text-xs text-stone-600">
                    {step.description}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-[#541d2a] bg-[#7a2e40]">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-5 text-xs text-[#faf5f0] sm:px-6">
          <span className="font-medium text-[#faf5f0]">Twiggy Genie</span>
          <div className="flex items-center gap-4">
            <Link href="/login" className="text-[#faf5f0] transition hover:text-white">
              Log In
            </Link>
            <Link href="/signup" className="text-[#faf5f0] transition hover:text-white">
              Sign Up
            </Link>
            <a
              href="https://github.com/Ashmita67/twiggy-genie-mcp"
              target="_blank"
              rel="noreferrer"
              className="text-[#faf5f0] transition hover:text-white"
            >
              GitHub
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
