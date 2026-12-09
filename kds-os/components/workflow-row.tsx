"use client";
import type { Item } from "@/types/db";
import { ItemMemoButton } from "./item-memos";
import { useItems } from "./item-workspace";
export function WorkflowRow({
  item,
  today,
  action,
}: {
  item: Item;
  today: string;
  action?: boolean;
}) {
  const { openItem, change } = useItems();
  const lastMemo = item.metadata?.memos?.at(-1)?.body;
  return (
    <li className="rounded-card border border-ink-200 bg-ink-0 px-3 py-2">
      <div className="flex items-center gap-2">
        <ItemMemoButton item={item} onClick={() => openItem(item.id)} />
        {action && (
          <button
            onClick={() =>
              void change(
                item.id,
                {
                  fields: { focus_date: today, status: "active" },
                  workflow: { waiting: false, follow_up_date: null },
                },
                "오늘 할 일로 가져왔어요.",
              )
            }
            className="min-h-11 shrink-0 rounded border border-ink-200 px-2 text-xs text-signal-600"
          >
            오늘 진행
          </button>
        )}
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-500">
        {item.due_date && (
          <span
            className={
              item.due_date < today && item.status !== "done"
                ? "text-danger"
                : ""
            }
          >
            마감 {item.due_date}
            {item.due_date < today && item.status !== "done" ? " · 지남" : ""}
          </span>
        )}
        {item.focus_date && <span>실행 {item.focus_date}</span>}
        {item.metadata?.follow_up_date && (
          <span className="text-signal-600">
            확인 {item.metadata.follow_up_date}
          </span>
        )}
        {(item.metadata?.schedule_history?.length ?? 0) >= 3 && (
          <span>일정 재조정 {item.metadata.schedule_history!.length}회</span>
        )}
      </div>
      {(item.metadata?.next_action || lastMemo) && (
        <p className="mt-2 line-clamp-2 whitespace-pre-wrap break-words text-xs leading-relaxed text-ink-500">
          {item.metadata?.next_action
            ? `다음 행동 · ${item.metadata.next_action}`
            : `최근 메모 · ${lastMemo}`}
        </p>
      )}
    </li>
  );
}
