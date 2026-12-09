"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Circle,
  CircleCheck,
  ChevronLeft,
  ChevronRight,
  GripVertical,
  Repeat,
} from "lucide-react";
import {
  DndContext,
  closestCenter,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
  sortableKeyboardCoordinates,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { supabase } from "@/lib/supabase/client";
import { useProject } from "@/components/app-shell";
import { SystemLine } from "@/components/system-line";
import { ProjectPicker } from "@/components/project-picker";
import { TimePicker, fmtTime } from "@/components/time-picker";
import { RoutineManager } from "@/components/routine-manager";
import { ItemMemoButton } from "@/components/item-memos";
import { useItems } from "@/components/item-workspace";
import { DailyProgress } from "@/components/daily-progress";
import { WorkflowRow } from "@/components/workflow-row";
import { todayGroups, itemDates } from "@/lib/item-workflow";
import { useToday } from "@/lib/use-today";
import { localDate, addDays } from "@/lib/dates";
import type { Item, Project, Routine } from "@/types/db";

function fmt(d: Date) {
  const off = d.getTimezoneOffset();
  return new Date(d.getTime() - off * 60000).toISOString().slice(0, 10);
}
const todayStr = () => fmt(new Date());
const monthDay = (iso: string) => {
  const [, m, d] = iso.split("-");
  return `${Number(m)}.${Number(d)}`;
};

function weekDatesFrom(anchor: Date) {
  const day = (anchor.getDay() + 6) % 7;
  const mon = new Date(anchor);
  mon.setDate(anchor.getDate() - day);
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(mon);
    d.setDate(mon.getDate() + i);
    return d;
  });
}
const WEEKDAY = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"];

// ── 오늘 할 일 한 줄 (드래그 가능) ─────────────────────────
function TodoRow({
  item,
  index,
  isTop,
  isDueToday,
  onToggle,
  onProjectChange,
  onOpenMemos,
}: {
  item: Item;
  index: number;
  isTop: boolean;
  isDueToday: boolean;
  onToggle: (it: Item) => void;
  onProjectChange: () => void;
  onOpenMemos: (item: Item) => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: item.id });
  const done = item.status === "done";
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };
  return (
    <div
      ref={setNodeRef}
      style={style}
      className={
        "flex items-center gap-2 rounded-card border px-3 py-3 " +
        (done
          ? "border-[0.5px] border-ink-200 bg-ink-0"
          : isTop
            ? "border-signal-400 bg-signal-50/40"
            : "border-[0.5px] border-ink-200 bg-ink-0")
      }
    >
      <button
        {...attributes}
        {...listeners}
        aria-label={`${item.title} 순서 변경`}
        className="flex min-h-11 w-7 shrink-0 items-center justify-center cursor-grab touch-none text-ink-300 hover:text-ink-400 active:cursor-grabbing"
        title="드래그로 순서 변경"
      >
        <GripVertical className="h-4 w-4" />
      </button>
      <span
        className={
          "w-5 font-mono text-[13px] font-medium " +
          (done ? "text-ink-400" : isTop ? "text-signal-400" : "text-ink-400")
        }
      >
        {String(index + 1).padStart(2, "0")}
      </span>
      {item.routine_id && <Repeat className="h-3 w-3 shrink-0 text-ink-300" />}
      <ItemMemoButton item={item} onClick={() => onOpenMemos(item)} />
      {isDueToday && !done && (
        <span className="shrink-0 rounded-full border-[0.5px] border-warning px-2 py-0.5 font-mono text-[10px] text-warning">
          오늘 마감
        </span>
      )}
      <div className="hidden items-center gap-2 sm:flex">
        <TimePicker
          itemId={item.id}
          dateAnchor={item.focus_date ?? item.due_date ?? todayStr()}
          startAt={item.start_at}
          endAt={item.end_at}
          onChanged={onProjectChange}
        />
        <ProjectPicker
          itemId={item.id}
          projectId={item.project_id}
          onChanged={onProjectChange}
        />
      </div>
      <button
        className="flex h-11 w-11 shrink-0 items-center justify-center"
        aria-label={`${item.title} 완료`}
        onClick={() => onToggle(item)}
      >
        {done ? (
          <CircleCheck className="h-[18px] w-[18px] text-success" />
        ) : (
          <Circle className="h-[18px] w-[18px] text-ink-300 hover:text-signal-400" />
        )}
      </button>
    </div>
  );
}

export default function CommandCenter() {
  const { active, userId, projects } = useProject();
  const projName = useMemo(() => {
    const map: Record<string, string> = {};
    projects.forEach((p: Project) => (map[p.id] = p.name));
    return map;
  }, [projects]);

  const {
    items: allItems,
    loaded,
    change,
    refresh,
    openItem,
    reportError,
  } = useItems();
  const today = useToday();
  const visibleItems = allItems.filter(
    (it) => !active || it.project_id === active,
  );
  const groups = todayGroups(visibleItems, today);
  const todos = [...groups.todos].sort(
    (a, b) => (a.focus_rank ?? Infinity) - (b.focus_rank ?? Infinity),
  );
  const doneToday = groups.done;
  const overdue = groups.overdue;
  const pending = useRef(new Set<string>());
  const [saving, setSaving] = useState(false);
  const [weekOffset, setWeekOffset] = useState(0);
  const [selectedDay, setSelectedDay] = useState<string | null>(todayStr());
  const [reviewText, setReviewText] = useState("");
  const [reviewSaved, setReviewSaved] = useState(false);
  const [addingSlot, setAddingSlot] = useState(false);
  const [routineOpen, setRoutineOpen] = useState(false);
  const [slotText, setSlotText] = useState("");

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const inbox = visibleItems.filter(
    (it) => it.status === "inbox" && it.type === "task",
  );
  const inboxCount = inbox.length;
  const oldest = [...inbox].sort((a, b) =>
    a.created_at.localeCompare(b.created_at),
  )[0]?.title;
  const todayReviews = visibleItems.filter(
    (it) => it.type === "review" && it.due_date === today,
  );
  const anchor = new Date();
  anchor.setDate(anchor.getDate() + weekOffset * 7);
  const days = weekDatesFrom(anchor);
  const wStart = fmt(days[0]);
  const wEnd = fmt(days[6]);

  // 오늘 해당하는 루틴을 items로 생성 (접속 시 lazy 생성, 중복은 DB 인덱스가 방어)
  const ensureRoutines = useCallback(async () => {
    if (!userId) return;
    const { data, error } = await supabase
      .from("routines")
      .select("*")
      .eq("user_id", userId)
      .eq("is_active", true);
    if (error) throw error;
    const list = (data as Routine[]) ?? [];
    if (!list.length) return;

    const now = new Date();
    const dow = (now.getDay() + 6) % 7; // 0=월
    const dom = now.getDate();
    const daysInMonth = new Date(
      now.getFullYear(),
      now.getMonth() + 1,
      0,
    ).getDate();
    const monday = (d: Date) => {
      const m = new Date(d);
      m.setDate(d.getDate() - ((d.getDay() + 6) % 7));
      m.setHours(0, 0, 0, 0);
      return m;
    };

    const due = list.filter((r) => {
      if (r.freq === "daily") return true;
      if (r.freq === "weekly") return (r.weekdays ?? []).includes(dow);
      if (r.freq === "biweekly") {
        if (!(r.weekdays ?? []).includes(dow)) return false;
        const anchor = monday(
          new Date(
            `${r.anchor_date ?? localDate(new Date(r.created_at))}T00:00:00`,
          ),
        );
        const diffW = Math.round(
          (monday(now).getTime() - anchor.getTime()) / (7 * 864e5),
        );
        return diffW % 2 === 0;
      }
      if (r.freq === "monthly") {
        const target = Math.min(r.month_day ?? 1, daysInMonth);
        return dom === target;
      }
      return false;
    });
    if (!due.length) return;

    const { data: existing, error: readError } = await supabase
      .from("items")
      .select("routine_id")
      .or(
        `focus_date.eq.${today},and(created_at.gte.${new Date(`${today}T00:00:00`).toISOString()},created_at.lt.${new Date(`${addDays(today, 1)}T00:00:00`).toISOString()})`,
      )
      .in(
        "routine_id",
        due.map((r) => r.id),
      );
    if (readError) throw readError;
    const have = new Set(
      ((existing as { routine_id: string }[]) ?? []).map((e) => e.routine_id),
    );
    const missing = due.filter((r) => !have.has(r.id));
    if (!missing.length) return;

    const inserted = await supabase.from("items").insert(
      missing.map((r) => ({
        user_id: userId,
        type: "task",
        title: r.title,
        status: "active",
        focus_date: today,
        routine_id: r.id,
        project_id: r.project_id,
      })),
    );
    if (inserted.error && inserted.error.code !== "23505") throw inserted.error;
  }, [userId, today]);

  const week: Record<string, Item[]> = {};
  const reviews: Record<string, Item[]> = {};
  visibleItems.forEach((it) => {
    if (it.type === "review") {
      if (it.due_date) (reviews[it.due_date] ??= []).push(it);
    } else
      itemDates(it).forEach((date) => {
        if (date >= wStart && date <= wEnd) (week[date] ??= []).push(it);
      });
  });
  // ⌘K 검색 등에서 /?date=YYYY-MM-DD 로 진입하면 그 주 + 그날을 선택
  useEffect(() => {
    const d = new URLSearchParams(window.location.search).get("date");
    if (!d || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return;
    const monday = (dt: Date) => {
      const day = (dt.getDay() + 6) % 7;
      const m = new Date(dt);
      m.setDate(dt.getDate() - day);
      m.setHours(0, 0, 0, 0);
      return m;
    };
    const target = new Date(`${d}T00:00:00`);
    const diff = Math.round(
      (monday(target).getTime() - monday(new Date()).getTime()) / (7 * 864e5),
    );
    // Initialize selection from the browser URL after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setWeekOffset(diff);
    setSelectedDay(d);
  }, []);

  useEffect(() => {
    void ensureRoutines()
      .then(refresh)
      .catch(() =>
        reportError("오늘의 루틴을 불러오지 못했어요. 새로고침해주세요."),
      );
  }, [ensureRoutines, refresh, reportError]);

  async function toggleDone(it: Item) {
    await change(
      it.id,
      { fields: { status: it.status === "done" ? "active" : "done" } },
      it.status === "done" ? "완료를 취소했어요." : "완료했어요.",
    );
  }
  async function handleDragEnd(e: DragEndEvent) {
    if (!e.over || e.active.id === e.over.id || pending.current.has("order"))
      return;
    const oldIdx = todos.findIndex((t) => t.id === e.active.id);
    const newIdx = todos.findIndex((t) => t.id === e.over!.id);
    if (oldIdx < 0 || newIdx < 0) return;
    pending.current.add("order");
    const results = await Promise.all(
      arrayMove(todos, oldIdx, newIdx).map((t, i) =>
        supabase
          .from("items")
          .update({ focus_rank: i + 1 })
          .eq("id", t.id)
          .eq("user_id", userId)
          .select("id"),
      ),
    );
    if (results.some((r) => r.error || !r.data?.length))
      reportError(
        "일부 순서를 저장하지 못했어요. 저장된 순서로 다시 불러옵니다.",
      );
    await refresh();
    pending.current.delete("order");
  }
  async function addTodo() {
    const title = slotText.trim();
    if (!title || pending.current.has("task")) return;
    pending.current.add("task");
    setSaving(true);
    try {
      const { error } = await supabase
        .from("items")
        .insert({
          user_id: userId,
          type: "task",
          title,
          status: "active",
          focus_date: today,
          focus_rank: todos.length + 1,
          project_id: active,
        });
      if (error) throw error;
      setAddingSlot(false);
      setSlotText("");
      await refresh();
    } catch {
      reportError("저장하지 못했어요. 입력 내용은 유지되니 다시 시도해주세요.");
    } finally {
      pending.current.delete("task");
      setSaving(false);
    }
  }
  async function addReview() {
    const title = reviewText.trim();
    if (!title || pending.current.has("review")) return;
    pending.current.add("review");
    try {
      const { error } = await supabase
        .from("items")
        .insert({
          user_id: userId,
          type: "review",
          title,
          status: "done",
          due_date: today,
          project_id: active,
        });
      if (error) throw error;
      setReviewText("");
      setReviewSaved(true);
      await refresh();
    } catch {
      reportError("회고를 저장하지 못했어요. 입력 내용은 유지됩니다.");
    } finally {
      pending.current.delete("review");
    }
  }
  if (!loaded) return <SystemLine>불러오는 중…</SystemLine>;

  const dueTodaySet = new Set(
    [...todos, ...doneToday]
      .filter((it) => it.due_date === today)
      .map((it) => it.id),
  );

  const hour = new Date().getHours();
  const greet =
    hour < 5
      ? "늦은 밤이에요"
      : hour < 12
        ? "좋은 아침"
        : hour < 18
          ? "좋은 오후"
          : "좋은 저녁";

  const selectedItems = selectedDay ? (week[selectedDay] ?? []) : [];
  const selectedReviews = selectedDay ? (reviews[selectedDay] ?? []) : [];
  const weekLabel =
    weekOffset === 0
      ? "이번 주"
      : weekOffset === -1
        ? "지난주"
        : weekOffset === 1
          ? "다음 주"
          : `${monthDay(wStart)} ~ ${monthDay(wEnd)}`;

  return (
    <div className="flex flex-col gap-5">
      <div>
        <SystemLine>
          {greet}. 오늘 할 일 {todos.length}개, inbox에 {inboxCount}개 대기 중.
        </SystemLine>
        {oldest && (
          <SystemLine>
            가장 오래 미룬 건 &ldquo;{oldest}&rdquo;. 위 3개가 오늘의
            우선순위예요.
          </SystemLine>
        )}
        <DailyProgress today={today} />
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between">
          <p className="font-mono text-[11px] tracking-wide text-ink-400">
            TODAY · 위 3개가 TOP 3
          </p>
          <button
            onClick={() => setRoutineOpen((v) => !v)}
            className={
              "flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[11px] transition " +
              (routineOpen
                ? "text-signal-600"
                : "text-ink-400 hover:text-signal-600")
            }
          >
            <Repeat className="h-3 w-3" />
            루틴
          </button>
        </div>
        {routineOpen && (
          <div className="mb-3">
            <RoutineManager
              onChanged={() => {
                void ensureRoutines()
                  .then(refresh)
                  .catch(() =>
                    reportError("루틴을 생성하지 못했어요. 새로고침해주세요."),
                  );
              }}
            />
          </div>
        )}
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={handleDragEnd}
        >
          <SortableContext
            items={todos.map((t) => t.id)}
            strategy={verticalListSortingStrategy}
          >
            <div className="flex flex-col gap-2">
              {todos.map((it, i) => (
                <TodoRow
                  key={it.id}
                  item={it}
                  index={i}
                  isTop={i < 3}
                  isDueToday={dueTodaySet.has(it.id)}
                  onToggle={toggleDone}
                  onOpenMemos={(it) => openItem(it.id)}
                  onProjectChange={() => {
                    void refresh();
                  }}
                />
              ))}
            </div>
          </SortableContext>
        </DndContext>

        {addingSlot ? (
          <div className="mt-2 flex items-center gap-2 rounded-card border border-dashed border-signal-400 px-3 py-3">
            <span className="w-5 font-mono text-[13px] text-ink-400">
              {String(todos.length + 1).padStart(2, "0")}
            </span>
            <input
              autoFocus
              value={slotText}
              onChange={(e) => setSlotText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") addTodo();
                if (e.key === "Escape") {
                  setAddingSlot(false);
                  setSlotText("");
                }
              }}
              readOnly={saving}
              maxLength={500}
              placeholder="오늘 할 일 입력 후 enter…"
              aria-label="오늘 할 일"
              className="min-w-0 flex-1 border-none bg-transparent text-sm text-ink-900 outline-none placeholder:text-ink-400"
            />
            <button
              disabled={saving || !slotText.trim()}
              onClick={addTodo}
              className="min-h-11 rounded bg-signal-400 px-3 text-sm text-white disabled:opacity-50"
            >
              저장
            </button>
          </div>
        ) : (
          <button
            onClick={() => {
              setAddingSlot(true);
              setSlotText("");
            }}
            className="mt-2 w-full rounded-card border border-dashed border-ink-300 px-3 py-2.5 text-left text-[13px] text-ink-400 hover:border-signal-400 hover:text-signal-600"
          >
            + 오늘 할 일 추가하거나 ⌘K
          </button>
        )}

        {doneToday.length > 0 && (
          <details className="mt-3">
            <summary className="cursor-pointer py-2 mb-1.5 font-mono text-[11px] text-ink-400">
              완료 {doneToday.length}
            </summary>
            <div className="flex flex-col gap-1.5">
              {doneToday.map((it) => (
                <div
                  key={it.id}
                  className="flex items-center gap-2 rounded-card border-[0.5px] border-ink-200 bg-ink-0 px-3 py-2"
                >
                  <ItemMemoButton item={it} onClick={() => openItem(it.id)} />
                  <button
                    className="flex h-11 w-11 shrink-0 items-center justify-center"
                    aria-label={`${it.title} 완료 취소`}
                    onClick={() => toggleDone(it)}
                  >
                    <CircleCheck className="h-[18px] w-[18px] text-success" />
                  </button>
                </div>
              ))}
            </div>
          </details>
        )}
      </div>

      {groups.followUp.length > 0 && (
        <section className="rounded-panel border border-signal-400 bg-signal-50/40 p-3">
          <h2 className="mb-2 text-sm font-medium text-signal-800">
            다시 확인 · {groups.followUp.length}개
          </h2>
          <p className="mb-3 text-xs text-ink-500">
            메모를 확인하고 오늘 진행하거나, 제목을 눌러 다음 확인 날짜를
            정하세요.
          </p>
          <ul className="space-y-2">
            {groups.followUp.map((it) => (
              <WorkflowRow key={it.id} item={it} today={today} action />
            ))}
          </ul>
        </section>
      )}
      {groups.waiting.length > 0 && (
        <details className="rounded-panel border border-ink-200 p-3">
          <summary className="cursor-pointer py-2 text-sm text-ink-700">
            대기 중 · {groups.waiting.length}개
          </summary>
          <p className="my-2 text-xs text-ink-500">
            확인 날짜가 없거나 아직 오지 않은 항목이에요.
          </p>
          <ul className="space-y-2">
            {groups.waiting.map((it) => (
              <WorkflowRow key={it.id} item={it} today={today} action />
            ))}
          </ul>
        </details>
      )}
      {overdue.length > 0 && (
        <div className="rounded-panel border-[0.5px] border-warning bg-ink-0 p-3.5">
          <div className="mb-2 flex items-center justify-between">
            <p className="font-mono text-[11px] text-warning">
              일정 다시 정하기 · {overdue.length}개
            </p>
          </div>
          <p className="mb-3 text-xs text-ink-500">
            제목을 눌러 다른 날·대기·보관을 선택할 수 있어요.
          </p>
          <ul className="space-y-2">
            {overdue.map((it) => (
              <WorkflowRow key={it.id} item={it} today={today} action />
            ))}
          </ul>
        </div>
      )}

      <div>
        <div className="mb-2 flex items-center justify-between">
          <p className="font-mono text-[11px] tracking-wide text-ink-400">
            {weekLabel}
          </p>
          <div className="flex items-center gap-1">
            <button
              aria-label="이전 주"
              onClick={() => {
                setWeekOffset((w) => w - 1);
                setSelectedDay(null);
              }}
              className="flex h-11 w-11 items-center justify-center rounded text-ink-400 hover:text-signal-600"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            {weekOffset !== 0 && (
              <button
                onClick={() => {
                  setWeekOffset(0);
                  setSelectedDay(today);
                }}
                className="rounded px-1.5 font-mono text-[11px] text-ink-400 hover:text-signal-600"
              >
                오늘
              </button>
            )}
            <button
              aria-label="다음 주"
              onClick={() => {
                setWeekOffset((w) => w + 1);
                setSelectedDay(null);
              }}
              className="flex h-11 w-11 items-center justify-center rounded text-ink-400 hover:text-signal-600"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
        <div className="grid grid-cols-7 gap-1.5">
          {days.map((d, i) => {
            const key = fmt(d);
            const n = (week[key] ?? []).length;
            const hasReview = (reviews[key] ?? []).length > 0;
            const isToday = key === today;
            const isSelected = key === selectedDay;
            return (
              <button
                key={key}
                onClick={() =>
                  setSelectedDay(
                    key === today ? today : isSelected ? null : key,
                  )
                }
                className={
                  "rounded-md py-2 text-center transition " +
                  (isSelected
                    ? "bg-signal-50"
                    : isToday
                      ? "border border-signal-400"
                      : "bg-ink-100 hover:bg-ink-200/60")
                }
              >
                <p
                  className={
                    "font-mono text-[11px] " +
                    (isSelected ? "text-signal-800" : "text-ink-400")
                  }
                >
                  {WEEKDAY[i]}
                </p>
                <p
                  className={
                    "mb-1 font-mono text-[10px] " +
                    (isToday ? "text-signal-400" : "text-ink-400")
                  }
                >
                  {monthDay(key)}
                </p>
                <div className="flex min-h-[7px] items-center justify-center gap-[3px]">
                  {Array.from({ length: Math.min(n, 4) }).map((_, k) => (
                    <span
                      key={k}
                      className="h-[5px] w-[5px] rounded-full bg-signal-400"
                    />
                  ))}
                  {n > 4 && (
                    <span className="font-mono text-[9px] text-ink-400">+</span>
                  )}
                  {hasReview && (
                    <span className="h-[5px] w-[5px] rounded-full bg-ink-300" />
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {selectedDay && selectedDay !== today && (
          <div className="mt-2 flex flex-col gap-2">
            <p className="font-mono text-[11px] text-ink-400">
              {monthDay(selectedDay)}
              {selectedItems.length === 0
                ? " · 항목 없음"
                : ` · ${selectedItems.length}개`}
            </p>
            {selectedItems.length > 0 && (
              <ul className="flex flex-col gap-1.5">
                {selectedItems.map((it) => (
                  <li
                    key={it.id}
                    className="flex items-center gap-2 rounded-card border-[0.5px] border-ink-200 bg-ink-0 px-3.5 py-2 text-sm"
                  >
                    <span className="font-mono text-[10px] text-ink-400">
                      {it.type}
                    </span>
                    <ItemMemoButton item={it} onClick={() => openItem(it.id)} />
                    {it.start_at && (
                      <span className="shrink-0 font-mono text-[10px] text-ink-400">
                        {fmtTime(it.start_at)}
                        {it.end_at ? `~${fmtTime(it.end_at)}` : ""}
                      </span>
                    )}
                    {it.project_id && projName[it.project_id] && (
                      <span className="shrink-0 rounded-full bg-signal-50 px-2 py-0.5 font-mono text-[10px] text-signal-800">
                        {projName[it.project_id]}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {selectedReviews.length > 0 && (
              <div className="rounded-card border-[0.5px] border-ink-200 bg-ink-100 px-3.5 py-2.5">
                <p className="mb-1.5 font-mono text-[10px] text-ink-400">
                  그날의 회고 · {selectedReviews.length}개
                </p>
                <ul className="flex flex-col gap-1">
                  {selectedReviews.map((r) => (
                    <li key={r.id} className="text-sm text-ink-700">
                      · {r.title}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="rounded-panel border-[0.5px] border-ink-200 bg-ink-0 p-4">
        <p className="mb-3 font-mono text-[11px] tracking-wide text-ink-400">
          EVENING · {monthDay(today)}
        </p>
        {todayReviews.length > 0 && (
          <ul className="mb-2 flex flex-col gap-1">
            {todayReviews.map((r) => (
              <li
                key={r.id}
                className="flex items-start gap-2 text-sm text-ink-700"
              >
                <span className="mt-[2px] font-mono text-[11px] text-signal-400">
                  ›
                </span>
                <span className="flex-1">{r.title}</span>
              </li>
            ))}
          </ul>
        )}
        <div className="flex items-center gap-2">
          <input
            value={reviewText}
            onChange={(e) => setReviewText(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && addReview()}
            placeholder="오늘 막힌 것 / 회고 한 줄… (여러 개 쌓임)"
            className="h-11 min-w-0 flex-1 rounded border-[0.5px] border-ink-200 bg-ink-50 px-3 text-sm text-ink-700 outline-none focus:border-signal-400"
          />
          <button
            onClick={addReview}
            className="h-9 shrink-0 rounded bg-signal-400 px-3 text-sm font-medium text-white transition active:scale-[0.98]"
          >
            추가
          </button>
        </div>
        {reviewSaved && (
          <p className="mt-1 font-mono text-[11px] text-signal-400">› 추가됨</p>
        )}
      </div>
    </div>
  );
}
