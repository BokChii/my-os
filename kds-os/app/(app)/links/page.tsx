"use client";
import { useEffect, useRef, useState } from "react";
import { Star, Archive, Trash2 } from "lucide-react";
import { supabase } from "@/lib/supabase/client";
import { useProject } from "@/components/app-shell";
import { SystemLine } from "@/components/system-line";
import { enrichLink } from "@/lib/enrich";
import { useItems } from "@/components/item-workspace";
import type { Item, ReadState } from "@/types/db";

const FILTERS: { key: "all" | "unread" | "read"; label: string }[] = [
  { key: "all", label: "전체" },
  { key: "unread", label: "읽기 전" },
  { key: "read", label: "읽음" },
];
export default function LinksPage() {
  const { active } = useProject();
  const {
    items: allItems,
    loaded,
    change,
    refresh,
    openItem,
    reportError,
    userId,
  } = useItems();
  const items = allItems
    .filter((it) => it.type === "link" && (!active || it.project_id === active))
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  const [filter, setFilter] = useState<"all" | "unread" | "read">("all");
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const tried = useRef<Set<string>>(new Set());

  useEffect(() => {
    const missing = allItems
      .filter(
        (it) =>
          it.type === "link" &&
          !it.metadata?.title &&
          it.url &&
          !tried.current.has(it.id),
      )
      .slice(0, 20);
    if (!missing.length) return;
    missing.forEach((it) => tried.current.add(it.id));
    void Promise.all(
      missing.map((it) => enrichLink(it.id, it.url!, it.metadata)),
    ).then(refresh);
  }, [allItems, refresh]);

  async function setRead(it: Item, rs: ReadState) {
    await change(
      it.id,
      { workflow: { read_state: rs } },
      "읽기 상태를 저장했어요.",
    );
  }
  async function toggleFav(it: Item) {
    await change(
      it.id,
      { fields: { is_favorite: !it.is_favorite } },
      "즐겨찾기를 변경했어요.",
    );
  }
  async function archive(it: Item) {
    await change(
      it.id,
      { fields: { is_archived: true } },
      "링크를 보관했어요.",
    );
  }
  async function remove(it: Item) {
    const { error } = await supabase
      .from("items")
      .delete()
      .eq("id", it.id)
      .eq("user_id", userId);
    if (error) {
      reportError("삭제하지 못했어요. 다시 시도해주세요.");
      return;
    }
    setConfirmId(null);
    await refresh();
  }

  if (!loaded) return <SystemLine>불러오는 중…</SystemLine>;

  const shown = items.filter((it) => {
    if (filter === "all") return true;
    // 과거 'reading' 상태는 '읽음'으로 취급
    const rs =
      it.metadata?.read_state === "unread" || !it.metadata?.read_state
        ? "unread"
        : "read";
    return rs === filter;
  });

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <SystemLine>
          {items.length === 0
            ? "아직 링크가 없어요. ⌘K로 첫 링크를 담아보세요."
            : `저장된 링크 ${items.length}개.`}
        </SystemLine>
        <div className="flex gap-1.5 font-mono text-[11px]">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              onClick={() => setFilter(f.key)}
              className={
                "rounded px-2 py-0.5 " +
                (filter === f.key
                  ? "bg-signal-50 text-signal-800"
                  : "text-ink-400 hover:text-ink-500")
              }
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <div className="columns-1 gap-3 sm:columns-2 md:columns-3">
        {shown.map((it) => {
          const m = it.metadata ?? {};
          const rs = (m.read_state ?? "unread") as ReadState;
          const domain =
            m.site_name ??
            (it.url ? new URL(it.url).hostname.replace(/^www\./, "") : "");
          return (
            <div
              key={it.id}
              className={
                "mb-3 break-inside-avoid overflow-hidden rounded-card border-[0.5px] border-ink-200 bg-ink-0 " +
                (rs === "read" ? "opacity-60" : "")
              }
            >
              <button
                onClick={() => openItem(it.id)}
                className="min-h-11 w-full px-3 text-left text-xs text-signal-600"
              >
                상세 · 메모 보기
              </button>
              {m.image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={m.image}
                  alt=""
                  className="w-full object-cover"
                  style={{ maxHeight: 160 }}
                />
              ) : (
                <div className="flex h-16 items-center justify-center bg-ink-100 font-mono text-[11px] text-ink-400">
                  {domain}
                </div>
              )}
              <div className="p-3">
                <a
                  href={it.url ?? "#"}
                  target="_blank"
                  rel="noreferrer"
                  onClick={() => {
                    if (rs !== "read") setRead(it, "read");
                  }}
                  className="line-clamp-2 text-sm font-medium text-ink-900 hover:text-signal-600"
                >
                  {m.title ?? it.title}
                </a>
                {m.description && (
                  <p className="mt-1 line-clamp-2 text-xs text-ink-500">
                    {m.description}
                  </p>
                )}
                <div className="mt-2 flex items-center justify-between">
                  <span className="font-mono text-[11px] text-ink-400">
                    {domain}
                  </span>
                  <div className="flex items-center gap-2 text-ink-400">
                    <button
                      onClick={() =>
                        setRead(it, rs === "read" ? "unread" : "read")
                      }
                      className={
                        "font-mono text-[11px] hover:text-signal-600 " +
                        (rs === "read" ? "text-ink-400" : "text-signal-600")
                      }
                      title="읽음 상태 토글"
                    >
                      {rs === "read" ? "읽음" : "읽기 전"}
                    </button>
                    <button
                      onClick={() => toggleFav(it)}
                      className={
                        it.is_favorite
                          ? "text-signal-400"
                          : "hover:text-signal-600"
                      }
                      title="중요"
                    >
                      <Star className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => archive(it)}
                      className="hover:text-signal-600"
                      title="보관 (숨김)"
                    >
                      <Archive className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => {
                        if (confirmId === it.id) {
                          remove(it);
                        } else {
                          setConfirmId(it.id);
                          setTimeout(
                            () => setConfirmId((c) => (c === it.id ? null : c)),
                            2500,
                          );
                        }
                      }}
                      className={
                        confirmId === it.id
                          ? "flex items-center gap-1 text-danger"
                          : "hover:text-danger"
                      }
                      title="삭제 (완전 삭제)"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      {confirmId === it.id && (
                        <span className="font-mono text-[10px]">한 번 더</span>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
