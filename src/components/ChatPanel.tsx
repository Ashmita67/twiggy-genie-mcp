"use client";

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import {
  Bot,
  Loader2,
  Send,
  Sparkles,
  Square,
  Trash2,
  User,
  UtensilsCrossed,
} from "lucide-react";
import { ToolTraceBadge } from "@/components/ToolTraceBadge";
import type { ChatMessage, UserProfile } from "@/components/types";

interface UsualOrderChip {
  dishName: string;
  restaurantName: string;
}

interface ChatPanelProps {
  profile: UserProfile | null;
  messages: ChatMessage[];
  isStreaming: boolean;
  onSend: (text: string) => void;
  onStop: () => void;
  onClearChat?: () => void;
  usualOrder?: UsualOrderChip | null;
}

function renderInlineFormatting(text: string): ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens.map((token, idx) => {
    if (token.startsWith("**") && token.endsWith("**") && token.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-stone-900">
          {token.slice(2, -2)}
        </strong>
      );
    }
    if (token.startsWith("`") && token.endsWith("`") && token.length > 2) {
      return (
        <code
          key={idx}
          className="rounded bg-stone-100 px-1 py-0.5 font-mono text-[0.85em] text-stone-800"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    return token;
  });
}

function SafeMessageBody({ content }: { content: string }) {
  const lines = content.split("\n");
  return (
    <div className="space-y-1.5 text-sm leading-relaxed text-stone-800">
      {lines.map((line, idx) => {
        const trimmed = line.trim();
        if (!trimmed) {
          return <div key={idx} className="h-1" />;
        }
        if (/^[-*•]\s+/.test(trimmed)) {
          return (
            <div key={idx} className="flex gap-2 pl-1">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-orange-400" />
              <span>{renderInlineFormatting(trimmed.replace(/^[-*•]\s+/, ""))}</span>
            </div>
          );
        }
        if (/^\d+\.\s+/.test(trimmed)) {
          const match = /^(\d+\.)\s+(.*)$/.exec(trimmed);
          return (
            <div key={idx} className="flex gap-2 pl-1">
              <span className="font-semibold text-orange-700">{match?.[1]}</span>
              <span>{renderInlineFormatting(match?.[2] ?? trimmed)}</span>
            </div>
          );
        }
        return <p key={idx}>{renderInlineFormatting(line)}</p>;
      })}
    </div>
  );
}

export function ChatPanel({
  profile,
  messages,
  isStreaming,
  onSend,
  onStop,
  onClearChat,
  usualOrder,
}: ChatPanelProps) {
  const [input, setInput] = useState("");
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, isStreaming]);

  const quickPrompts = profile
    ? [
        `Find ${profile.diet} options under ₹${Math.min(400, profile.budget)}`,
        "Show my cart",
        `Open restaurants in ${profile.city}`,
        "Kuch spicy veg dikhao under ₹300",
        "Preview my order",
      ]
    : ["Find veg options under ₹400", "Show my cart", "Kuch spicy veg dikhao under ₹300"];

  const submitCurrent = () => {
    const trimmed = input.trim();
    if (!trimmed || !profile || isStreaming) return;
    setInput("");
    onSend(trimmed);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    submitCurrent();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submitCurrent();
    }
  };

  return (
    <section
      aria-label="Genie Chat"
      className="flex min-h-[540px] flex-col overflow-hidden rounded-2xl border border-stone-200/90 bg-white shadow-xs lg:h-[calc(100vh-110px)]"
    >
      <div className="flex items-center justify-between border-b border-stone-100 bg-[#FFFDF9] px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-orange-100 text-orange-700">
            <Bot className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-sm font-semibold text-stone-900">Genie Chat</h2>
            <p className="text-[11px] text-stone-500">
              {profile
                ? `Connected to /mcp • ${profile.diet} • ${profile.city}`
                : "Start a session above to connect to /mcp"}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {isStreaming && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-orange-50 px-2.5 py-1 text-[11px] font-medium text-orange-700 ring-1 ring-orange-200/70">
              <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
              Thinking…
            </span>
          )}
          {onClearChat && messages.length > 0 && !isStreaming && (
            <button
              type="button"
              onClick={onClearChat}
              className="inline-flex items-center gap-1 rounded-full border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-medium text-stone-500 transition hover:border-red-200 hover:bg-red-50 hover:text-red-700"
            >
              <Trash2 className="h-3 w-3" aria-hidden="true" />
              Clear Chat
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
        {!profile ? (
          <div className="flex h-full flex-col items-center justify-center px-6 py-12 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-orange-50 text-orange-600 ring-1 ring-orange-200/60">
              <UtensilsCrossed className="h-6 w-6" aria-hidden="true" />
            </div>
            <h3 className="text-base font-semibold text-stone-900">
              Ready to order safely
            </h3>
            <p className="mt-1 max-w-sm text-sm text-stone-500">
              Set your city, diet, allergens, and budget in the profile bar above
              to mint an isolated Bearer token and start chatting with Genie.
            </p>
          </div>
        ) : messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center px-4 py-10 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-orange-100 to-amber-100 text-orange-700">
              <Sparkles className="h-6 w-6" aria-hidden="true" />
            </div>
            <h3 className="text-base font-semibold text-stone-900">
              What are you craving in {profile.city}?
            </h3>
            <p className="mt-1 max-w-md text-xs text-stone-500">
              Every search, cart edit, preview, and order flows through MCP tool
              calls guarded by server-side diet, allergen, and confirmation checks.
            </p>
            <div className="mt-5 flex max-w-lg flex-wrap justify-center gap-2">
              {usualOrder?.dishName && (
                <button
                  type="button"
                  onClick={() =>
                    onSend(
                      `Reorder my usual: ${usualOrder.dishName} from ${usualOrder.restaurantName}`
                    )
                  }
                  className="rounded-full border border-[#ea580c]/30 bg-white px-3.5 py-1.5 text-xs font-semibold text-[#c2410c] shadow-2xs transition hover:border-[#ea580c]/60 hover:bg-orange-50"
                >
                  Reorder my usual: {usualOrder.dishName}
                </button>
              )}
              {quickPrompts.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => onSend(prompt)}
                  className="rounded-full border border-orange-200 bg-orange-50/70 px-3.5 py-1.5 text-xs font-medium text-orange-800 transition hover:border-orange-300 hover:bg-orange-100"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => {
            const isUser = msg.role === "user";
            return (
              <div
                key={msg.id}
                className={`flex gap-2.5 ${isUser ? "justify-end" : "justify-start"}`}
              >
                {!isUser && (
                  <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-orange-100 text-orange-700">
                    <Bot className="h-4 w-4" aria-hidden="true" />
                  </div>
                )}

                <div
                  className={`max-w-[85%] space-y-2 ${
                    isUser ? "items-end" : "items-start"
                  }`}
                >
                  {!isUser && msg.traces.length > 0 && (
                    <div className="space-y-1.5">
                      {msg.traces.map((trace) => (
                        <ToolTraceBadge key={trace.toolCallId} trace={trace} />
                      ))}
                    </div>
                  )}

                  {(msg.content || msg.isStreaming || msg.error) && (
                    <div
                      className={`rounded-2xl px-3.5 py-2.5 ${
                        isUser
                          ? "rounded-tr-sm bg-[#E05A2B] text-white shadow-xs"
                          : "rounded-tl-sm border border-stone-200/80 bg-[#FAF7F2] text-stone-800"
                      }`}
                    >
                      {isUser ? (
                        <p className="whitespace-pre-wrap text-sm leading-relaxed">
                          {msg.content}
                        </p>
                      ) : msg.content ? (
                        <SafeMessageBody content={msg.content} />
                      ) : msg.isStreaming ? (
                        <div className="flex items-center gap-2 text-xs text-stone-500">
                          <Loader2
                            className="h-3.5 w-3.5 animate-spin text-orange-500"
                            aria-hidden="true"
                          />
                          <span>Working with MCP tools…</span>
                        </div>
                      ) : null}

                      {msg.error && (
                        <p
                          role="alert"
                          className="mt-2 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-700"
                        >
                          {msg.error}
                        </p>
                      )}
                    </div>
                  )}
                </div>

                {isUser && (
                  <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-stone-800 text-white">
                    <User className="h-3.5 w-3.5" aria-hidden="true" />
                  </div>
                )}
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      <div className="border-t border-stone-100 bg-[#FFFDF9] p-3">
        {profile && messages.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-1.5">
            {quickPrompts.slice(0, 4).map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={isStreaming}
                onClick={() => onSend(prompt)}
                className="rounded-full border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-medium text-stone-600 transition hover:border-orange-300 hover:bg-orange-50 hover:text-orange-800 disabled:opacity-50"
              >
                {prompt}
              </button>
            ))}
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex items-end gap-2">
          <label htmlFor="chat-input" className="sr-only">
            Message Twiggy Genie
          </label>
          <textarea
            id="chat-input"
            rows={1}
            disabled={!profile}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={
              profile
                ? "Ask for dishes, tweak your cart, or confirm an order…"
                : "Create a session above to start chatting…"
            }
            className="max-h-28 min-h-[42px] flex-1 resize-none rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20 disabled:bg-stone-100 disabled:text-stone-400"
          />

          {isStreaming ? (
            <button
              type="button"
              onClick={onStop}
              className="inline-flex h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-stone-800 px-3.5 text-sm font-medium text-white transition hover:bg-stone-900"
            >
              <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
              <span className="hidden sm:inline">Stop</span>
            </button>
          ) : (
            <button
              type="submit"
              disabled={!profile || !input.trim()}
              className="inline-flex h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#E05A2B] px-4 text-sm font-semibold text-white shadow-xs transition hover:bg-[#C84A1E] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Send</span>
            </button>
          )}
        </form>
      </div>
    </section>
  );
}
