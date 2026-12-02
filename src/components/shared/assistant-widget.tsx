"use client";

/**
 * Floating AI assistant chat — mounted inside AppShell so it is available on
 * every dashboard page (including /help). Designed for ages 17-70:
 * large tap targets, quick-question chips, short honest source labels,
 * keyboard support (Enter to send, Shift+Enter for newline, Esc to close).
 */

import * as React from "react";
import { Bot, RotateCcw, SendHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { VoiceGuide } from "@/components/shared/voice-guide";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  /** Where the reply came from — shown honestly under assistant bubbles. */
  source?: string;
}

const MAX_CONTENT = 600;

const QUICK_QUESTIONS = [
  "چطور شروع کنم؟",
  "امتیازدهی چگونه کار می‌کند؟",
  "حالت تمرکز چیست؟",
  "یک مثال کامل بزن",
] as const;

const GREETING =
  "سلام! من دستیار FocusOS هستم. هر سؤالی درباره‌ی استفاده از برنامه داری بپرس — از ثبت اولین ایده تا خواندن گزارش‌ها. سؤال کوتاه و ساده کافی است.";

function sourceLabel(source?: string): string | null {
  if (!source) return null;
  if (source === "fallback") return "راهنمای داخلی FocusOS";
  return "پاسخ از مدل هوش مصنوعی";
}

export function AssistantWidget() {
  const [open, setOpen] = React.useState(false);
  const [messages, setMessages] = React.useState<ChatMessage[]>([]);
  const [input, setInput] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const listRef = React.useRef<HTMLDivElement>(null);
  const inputRef = React.useRef<HTMLTextAreaElement>(null);

  React.useEffect(() => {
    if (open) {
      inputRef.current?.focus();
    }
  }, [open]);

  React.useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight });
  }, [messages, busy, open]);

  const send = React.useCallback(
    async (question?: string) => {
      const text = (question ?? input).trim();
      if (!text || busy) return;
      const userMessage: ChatMessage = { role: "user", content: text.slice(0, MAX_CONTENT) };
      const history: ChatMessage[] = [...messages, userMessage];
      setMessages(history);
      setInput("");
      setBusy(true);
      setError(null);
      try {
        const res = await fetch("/api/assistant", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            messages: history
              .filter((m) => m.content.length > 0)
              .map(({ role, content }) => ({ role, content }))
              .slice(-10),
          }),
        });
        const json = (await res.json().catch(() => null)) as {
          ok?: boolean;
          data?: { reply?: string; source?: string };
          error?: { message?: string };
        } | null;
        if (!res.ok || !json?.ok || !json.data?.reply) {
          throw new Error(json?.error?.message ?? "پاسخ دستیار دریافت نشد — دوباره تلاش کنید.");
        }
        setMessages([
          ...history,
          { role: "assistant", content: json.data.reply, source: json.data.source },
        ]);
      } catch (e) {
        setError(e instanceof Error ? e.message : "خطای شبکه — دوباره تلاش کنید.");
      } finally {
        setBusy(false);
        inputRef.current?.focus();
      }
    },
    [busy, input, messages]
  );

  const reset = () => {
    setMessages([]);
    setError(null);
    inputRef.current?.focus();
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void send();
    }
  };

  const onKeyDownPanel = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") setOpen(false);
  };

  return (
    <>
      {open ? (
        <div
          className="fixed bottom-4 left-4 z-50 flex h-[min(70vh,34rem)] w-[min(92vw,26rem)] flex-col overflow-hidden rounded-2xl border bg-card shadow-xl"
          role="dialog"
          aria-label="گفتگو با دستیار هوشمند FocusOS"
          onKeyDown={onKeyDownPanel}
        >
          {/* Header */}
          <div className="flex items-center gap-2 bg-primary px-4 py-3 text-primary-foreground">
            <Bot className="size-5 shrink-0" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold">دستیار هوشمند</p>
              <p className="truncate text-xs opacity-80">
                راهنمای شما در FocusOS — ساده بپرسید، ساده جواب بگیرید
              </p>
            </div>
            {/* Persian audio guide for the assistant itself — same shared player as page headers. */}
            <VoiceGuide
              clip="assistant"
              compact
              className="border-primary-foreground/40 bg-transparent text-primary-foreground hover:bg-primary-foreground/15 hover:text-primary-foreground"
            />
            <Button
              variant="ghost"
              size="icon"
              className="size-9 text-primary-foreground hover:bg-primary-foreground/15 hover:text-primary-foreground"
              onClick={reset}
              aria-label="گفتگوی جدید"
              title="گفتگوی جدید"
            >
              <RotateCcw className="size-4" aria-hidden="true" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="size-9 text-primary-foreground hover:bg-primary-foreground/15 hover:text-primary-foreground"
              onClick={() => setOpen(false)}
              aria-label="بستن دستیار"
              title="بستن"
            >
              <X className="size-4" aria-hidden="true" />
            </Button>
          </div>

          {/* Messages */}
          <div
            ref={listRef}
            className="flex-1 space-y-3 overflow-y-auto px-3 py-4"
            aria-live="polite"
          >
            <div className="flex justify-start">
              <p className="max-w-[85%] rounded-2xl rounded-ss-none bg-muted px-3.5 py-2.5 text-sm leading-7">
                {GREETING}
              </p>
            </div>

            {messages.length === 0 && !busy ? (
              <div className="flex flex-wrap gap-2 pt-1">
                {QUICK_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => void send(q)}
                    className="h-9 rounded-full border bg-background px-3 text-sm text-foreground transition-colors hover:border-primary hover:text-primary disabled:opacity-50"
                    disabled={busy}
                  >
                    {q}
                  </button>
                ))}
              </div>
            ) : null}

            {messages.map((m, i) =>
              m.role === "user" ? (
                <div key={i} className="flex justify-end">
                  <p className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-se-none bg-primary px-3.5 py-2.5 text-sm leading-7 text-primary-foreground">
                    {m.content}
                  </p>
                </div>
              ) : (
                <div key={i} className="flex flex-col items-start gap-1">
                  <p className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-ss-none bg-muted px-3.5 py-2.5 text-sm leading-7">
                    {m.content}
                  </p>
                  {sourceLabel(m.source) ? (
                    <span className="px-1 text-[11px] text-muted-foreground">
                      {sourceLabel(m.source)}
                    </span>
                  ) : null}
                </div>
              )
            )}

            {busy ? (
              <div className="flex justify-start" aria-label="دستیار در حال نوشتن پاسخ است">
                <p className="flex items-center gap-1.5 rounded-2xl rounded-ss-none bg-muted px-3.5 py-3">
                  {[0, 1, 2].map((i) => (
                    <span
                      key={i}
                      className="size-2 animate-pulse rounded-full bg-muted-foreground/70"
                      style={{ animationDelay: `${i * 150}ms` }}
                    />
                  ))}
                </p>
              </div>
            ) : null}

            {error ? (
              <div
                className="rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm leading-6 text-destructive"
                role="alert"
              >
                {error}
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-2 h-8"
                  onClick={() => setError(null)}
                >
                  باشه
                </Button>
              </div>
            ) : null}
          </div>

          {/* Composer */}
          <div className="border-t p-3">
            <div className="flex items-end gap-2">
              <Textarea
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={onKeyDown}
                placeholder="سؤالت را بنویس… (Enter برای ارسال)"
                aria-label="متن سؤال برای دستیار"
                maxLength={MAX_CONTENT}
                rows={2}
                className="min-h-11 flex-1 resize-none text-sm"
              />
              <Button
                onClick={() => void send()}
                disabled={busy || !input.trim()}
                size="icon"
                className="size-11 shrink-0 rounded-xl"
                aria-label="ارسال سؤال"
              >
                <SendHorizontal className="size-5 -scale-x-100" aria-hidden="true" />
              </Button>
            </div>
            <p className="mt-1.5 px-1 text-[11px] text-muted-foreground">
              فقط متن همین گفتگو برای پاسخ‌سازی دیده می‌شود؛ داده‌های حساب شما ارسال نمی‌شود.
            </p>
          </div>
        </div>
      ) : (
        <Button
          onClick={() => setOpen(true)}
          className={cn(
            "fixed bottom-4 left-4 z-50 h-12 gap-2 rounded-full px-4 shadow-lg",
            "text-sm font-bold"
          )}
          aria-label="باز کردن دستیار هوشمند FocusOS"
          aria-expanded={open}
        >
          <Bot className="size-5" aria-hidden="true" />
          <span className="hidden sm:inline">دستیار هوشمند</span>
          <span className="sr-only sm:hidden">دستیار هوشمند</span>
        </Button>
      )}
    </>
  );
}
