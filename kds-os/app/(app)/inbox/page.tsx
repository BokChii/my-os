"use client";
import {
  Circle,
  FileText,
  Link2,
  Calendar,
  Copy,
  CalendarPlus,
} from "lucide-react";
import { useItems } from "@/components/item-workspace";
import { ItemMemoButton } from "@/components/item-memos";
import { useToday } from "@/lib/use-today";
import { useProject } from "@/components/app-shell";
import { SystemLine } from "@/components/system-line";
import { ProjectPicker } from "@/components/project-picker";
import type { Item, ItemType } from "@/types/db";

const icon: Record<ItemType, React.ElementType> = {
  task: Circle,
  note: FileText,
  link: Link2,
  event: Calendar,
  template: Copy,
  review: FileText,
};
const daysSince = (iso: string) =>
  Math.floor((Date.now() - +new Date(iso)) / 864e5);

export default function InboxPage() {
  const { active } = useProject();
  const { items: allItems, loaded, change, openItem, refresh } = useItems();
  const today = useToday();
  const items = allItems
    .filter(
      (it) =>
        it.status === "inbox" &&
        it.type !== "link" &&
        (!active || it.project_id === active),
    )
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  const load = refresh;
  async function patch(id: string, fields: Partial<Item>) {
    await change(
      id,
      { fields },
      fields.is_archived ? "항목을 보관했어요." : "일정을 저장했어요.",
    );
  }
  if (!loaded) return <SystemLine>불러오는 중…</SystemLine>;
  if (items.length === 0) return <SystemLine>inbox zero. 훌륭해요.</SystemLine>;

  const stale = items.filter((it) => daysSince(it.created_at) >= 7).length;

  return (
    <div className="flex flex-col gap-3">
      <SystemLine>
        정리되지 않은 항목 {items.length}개
        {stale > 0 ? `, ${stale}개는 7일 넘게 방치됨` : ""}.
      </SystemLine>
      <ul className="flex flex-col gap-1.5">
        {items.map((it) => {
          const I = icon[it.type];
          const old = daysSince(it.created_at) >= 7;
          return (
            <li
              key={it.id}
              className="flex items-center gap-2 rounded-card border-[0.5px] border-ink-200 bg-ink-0 px-2 py-2.5"
            >
              {old && (
                <span
                  className="h-1.5 w-1.5 shrink-0 rounded-full bg-warning"
                  title="7일+ 방치"
                />
              )}
              <I className="h-4 w-4 shrink-0 text-ink-400" />
              <ItemMemoButton item={it} onClick={() => openItem(it.id)} />
              <div className="hidden sm:block">
                <ProjectPicker
                  itemId={it.id}
                  projectId={it.project_id}
                  onChanged={load}
                />
              </div>
              <div className="flex shrink-0 items-center gap-1.5 font-mono text-[11px]">
                <button
                  onClick={() =>
                    patch(it.id, { status: "active", focus_date: today })
                  }
                  className="min-h-11 rounded border-[0.5px] border-ink-200 px-2 py-0.5 text-ink-500 hover:border-signal-400 hover:text-signal-600"
                >
                  오늘
                </button>
                <label
                  className="relative flex h-11 w-9 cursor-pointer items-center justify-center overflow-hidden rounded border-[0.5px] border-ink-200 text-ink-400 hover:border-signal-400 hover:text-signal-600"
                  title="실행 예정일 지정"
                >
                  <CalendarPlus className="h-3.5 w-3.5" />
                  <input
                    aria-label={`${it.title} 실행 예정일`}
                    type="date"
                    onChange={(e) =>
                      e.target.value &&
                      patch(it.id, {
                        focus_date: e.target.value,
                        status: "active",
                      })
                    }
                    className="absolute inset-0 cursor-pointer opacity-0"
                  />
                </label>
                <button
                  onClick={() => patch(it.id, { is_archived: true })}
                  className="min-h-11 rounded border-[0.5px] border-ink-200 px-2 py-0.5 text-ink-400 hover:border-danger hover:text-danger"
                >
                  보관
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
