"use client";

import { useEffect, useRef, useState } from "react";
import { MessageSquare } from "lucide-react";
import { supabase } from "@/lib/supabase/client";
import {
  appendItemMemo,
  getItemMemos,
  loadItemMetadata,
  MEMO_MAX_LENGTH,
} from "@/lib/item-memos";
import type { Item, ItemMemo } from "@/types/db";

export function ItemMemoButton({
  item,
  onClick,
}: {
  item: Pick<Item, "title" | "status" | "metadata">;
  onClick: () => void;
}) {
  const count = getItemMemos(item.metadata).length;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${item.title} · 상세 열기 · 메모 ${count}개`}
      aria-haspopup="dialog"
      className="group flex min-w-0 flex-1 items-center gap-2 min-h-11 rounded py-1 text-left outline-none hover:text-signal-600 focus-visible:ring-2 focus-visible:ring-signal-400"
    >
      <span
        className={`truncate text-sm ${item.status === "done" ? "text-ink-400 line-through" : "text-ink-700 group-hover:text-signal-600"}`}
      >
        {item.title}
      </span>
      <span
        className={`flex shrink-0 items-center gap-1 font-mono text-[11px] ${count ? "text-signal-600" : "text-ink-400"}`}
      >
        <MessageSquare aria-hidden="true" className="h-3.5 w-3.5" />
        {count > 0 ? count : <span className="sr-only">메모 추가</span>}
      </span>
      {item.status !== "done" && item.metadata?.waiting && (
        <span className="shrink-0 rounded bg-ink-100 px-1.5 py-0.5 text-[11px] text-ink-500">
          대기
        </span>
      )}
    </button>
  );
}

export function ItemMemoPanel({
  item,
  userId,
  draft,
  onDraftChange,
  onSaved,
  onSavingChange,
  disabled = false,
}: {
  item: Pick<Item, "id" | "title">;
  userId: string;
  draft: string;
  onDraftChange: (value: string) => void;
  onSaved: (metadata: Item["metadata"]) => void;
  onSavingChange?: (saving: boolean) => void;
  disabled?: boolean;
}) {
  const [memos, setMemos] = useState<ItemMemo[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [reload, setReload] = useState(0);
  const savingRef = useRef(false);
  const pendingMemo = useRef<ItemMemo | null>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    let cancelled = false;
    loadItemMetadata(supabase, item.id, userId)
      .then((metadata) => {
        if (!cancelled) setMemos(getItemMemos(metadata));
      })
      .catch((error: unknown) => {
        if (!cancelled)
          setLoadError(
            error instanceof Error
              ? error.message
              : "메모를 불러오지 못했어요.",
          );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [item.id, userId, reload]);

  async function save() {
    const body = draft.trim();
    if (
      disabled ||
      savingRef.current ||
      loading ||
      loadError ||
      !body ||
      body.length > MEMO_MAX_LENGTH
    )
      return;
    savingRef.current = true;
    setSaving(true);
    onSavingChange?.(true);
    setSaveError("");
    setSaved(false);
    try {
      const memo =
        pendingMemo.current?.body === body
          ? pendingMemo.current
          : {
              id: crypto.randomUUID(),
              body,
              created_at: new Date().toISOString(),
            };
      pendingMemo.current = memo;
      const metadata = await appendItemMemo(supabase, item.id, userId, memo);
      setMemos(getItemMemos(metadata));
      onSaved(metadata);
      onDraftChange("");
      pendingMemo.current = null;
      setSaved(true);
    } catch (error) {
      setSaveError(
        error instanceof Error
          ? error.message
          : "메모를 저장하지 못했어요. 다시 시도해주세요.",
      );
    } finally {
      savingRef.current = false;
      setSaving(false);
      onSavingChange?.(false);
      textarea.current?.focus();
    }
  }

  return (
    <section
      aria-label="항목 메모"
      className="space-y-4 border-t border-ink-200 pt-4"
    >
      <div aria-busy={loading}>
        <p className="mb-2 font-mono text-[11px] text-ink-400">
          메모{!loading && !loadError ? ` ${memos.length}개` : ""}
        </p>
        {loading ? (
          <p role="status" className="py-4 text-sm text-ink-500">
            메모를 불러오는 중…
          </p>
        ) : loadError ? (
          <div role="alert" className="text-sm text-danger">
            <p>{loadError}</p>
            <button
              type="button"
              className="mt-2 underline"
              onClick={() => {
                setLoading(true);
                setLoadError("");
                setReload((n) => n + 1);
              }}
            >
              다시 불러오기
            </button>
          </div>
        ) : memos.length === 0 ? (
          <p className="rounded-card bg-ink-50 px-3 py-4 text-sm text-ink-500">
            아직 메모가 없어요. 첫 메모를 남겨보세요.
          </p>
        ) : (
          <ol className="flex max-h-[30dvh] flex-col gap-2 overflow-y-auto">
            {[...memos].reverse().map((memo) => (
              <li
                key={memo.id}
                className="rounded-card border-[0.5px] border-ink-200 bg-ink-50 px-3 py-2.5"
              >
                <time
                  dateTime={memo.created_at}
                  className="font-mono text-[11px] text-ink-400"
                >
                  {new Date(memo.created_at).toLocaleString("ko-KR", {
                    year: "numeric",
                    month: "long",
                    day: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </time>
                <p className="mt-1.5 whitespace-pre-wrap break-words text-sm leading-relaxed text-ink-700">
                  {memo.body}
                </p>
              </li>
            ))}
          </ol>
        )}
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
        className="flex flex-col gap-2 border-t border-ink-200 pt-4"
      >
        <label
          htmlFor="item-memo-body"
          className="text-sm font-medium text-ink-700"
        >
          새 메모
        </label>
        <textarea
          ref={textarea}
          id="item-memo-body"
          value={draft}
          readOnly={saving || disabled}
          maxLength={MEMO_MAX_LENGTH}
          rows={4}
          placeholder="예: 담당자 답변 대기 중. 내일 오전에 다시 확인하기."
          onChange={(event) => {
            onDraftChange(event.target.value);
            setSaved(false);
            setSaveError("");
          }}
          className="w-full resize-y rounded-card border-[0.5px] border-ink-200 bg-ink-0 px-3 py-2 text-sm text-ink-700 outline-none focus:border-signal-400"
        />
        <p className="text-xs text-ink-400">
          작성 중인 내용은 창을 닫아도 앱에 머무는 동안 유지돼요.
        </p>
        {saveError && (
          <p role="alert" className="text-sm text-danger">
            {saveError}
          </p>
        )}
        <div className="flex items-center justify-between gap-2">
          <p role="status" className="text-xs text-success">
            {saved ? "메모를 저장했어요." : ""}
          </p>
          <button
            type="submit"
            disabled={
              disabled || loading || !!loadError || saving || !draft.trim()
            }
            className="rounded bg-signal-400 px-4 py-2 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? "저장 중…" : "메모 추가"}
          </button>
        </div>
      </form>
    </section>
  );
}
