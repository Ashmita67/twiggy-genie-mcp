"use client";

import {
  CheckCircle2,
  ChevronRight,
  Loader2,
  ShieldAlert,
  Wrench,
} from "lucide-react";
import type { ToolTrace } from "@/components/types";

interface ToolTraceBadgeProps {
  trace: ToolTrace;
}

function formatJson(value: unknown): string {
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

export function ToolTraceBadge({ trace }: ToolTraceBadgeProps) {
  const isError = trace.status === "error";
  const isPending = trace.status === "pending";

  const containerStyle = isError
    ? "border-red-200 bg-red-50/80 text-red-900"
    : isPending
      ? "border-amber-200 bg-amber-50/70 text-amber-900"
      : "border-stone-200/90 bg-stone-50/90 text-stone-700";

  return (
    <details
      open={isError}
      className={`group rounded-xl border text-xs transition ${containerStyle}`}
    >
      <summary className="flex cursor-pointer list-none items-center gap-2 px-2.5 py-1.5 select-none [&::-webkit-details-marker]:hidden">
        <ChevronRight
          className="h-3.5 w-3.5 shrink-0 opacity-60 transition-transform group-open:rotate-90"
          aria-hidden="true"
        />
        {isPending ? (
          <Loader2
            className="h-3.5 w-3.5 shrink-0 animate-spin text-amber-600"
            aria-hidden="true"
          />
        ) : isError ? (
          <ShieldAlert
            className="h-3.5 w-3.5 shrink-0 text-red-600"
            aria-hidden="true"
          />
        ) : (
          <CheckCircle2
            className="h-3.5 w-3.5 shrink-0 text-emerald-600"
            aria-hidden="true"
          />
        )}

        <Wrench className="h-3 w-3 shrink-0 opacity-50" aria-hidden="true" />
        <code className="font-mono text-[11px] font-semibold">
          {trace.toolName}
        </code>

        {isError && trace.errorCode && (
          <span className="ml-auto inline-flex items-center rounded-md bg-red-600 px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-wide text-white">
            {trace.errorCode}
          </span>
        )}
        {!isError && (
          <span className="ml-auto text-[10px] font-medium uppercase tracking-wider opacity-60">
            {isPending ? "calling" : "ok"}
          </span>
        )}
      </summary>

      <div className="space-y-2 border-t border-current/10 px-3 py-2">
        {isError && trace.errorMessage && (
          <div className="rounded-lg border border-red-200 bg-white/90 px-2.5 py-1.5 text-[11px] font-medium text-red-800">
            {trace.errorMessage}
          </div>
        )}

        <div>
          <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider opacity-60">
            Arguments
          </div>
          <pre className="max-h-36 overflow-auto rounded-lg bg-white/80 p-2 font-mono text-[10.5px] leading-relaxed text-stone-800 ring-1 ring-black/5">
            {formatJson(trace.args ?? {})}
          </pre>
        </div>

        {trace.result !== undefined && (
          <div>
            <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider opacity-60">
              {isError ? "Guardrail Response" : "Result"}
            </div>
            <pre className="max-h-48 overflow-auto rounded-lg bg-white/80 p-2 font-mono text-[10.5px] leading-relaxed text-stone-800 ring-1 ring-black/5">
              {formatJson(trace.result)}
            </pre>
          </div>
        )}
      </div>
    </details>
  );
}
