"use client";
import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, CircleCheck } from "lucide-react";
import { useItems } from "@/components/item-workspace";
import { ItemMemoButton } from "@/components/item-memos";
import { WorkflowRow } from "@/components/workflow-row";
import {
  completionDate,
  itemDates,
  isWaiting,
  needsFollowUp,
} from "@/lib/item-workflow";
import { localDate, addDays } from "@/lib/dates";
import { useToday } from "@/lib/use-today";
import { useProject } from "@/components/app-shell";
import { SystemLine } from "@/components/system-line";
import type { Item, Project } from "@/types/db";

function fmt(d: Date) {
  const off = d.getTimezoneOffset();
  return new Date(d.getTime() - off * 60000).toISOString().slice(0, 10);
}
const monthDay = (iso: string) => {
  const [, m, d] = iso.split("-");
  return `${Number(m)}.${Number(d)}`;
};
function weekRange(offset: number) {
  const now = new Date();
  now.setDate(now.getDate() + offset * 7);
  const day = (now.getDay() + 6) % 7;
  const mon = new Date(now);
  mon.setDate(now.getDate() - day);
  const sun = new Date(mon);
  sun.setDate(mon.getDate() + 6);
  return { wStart: fmt(mon), wEnd: fmt(sun) };
}

export default function WeeklyReview() {
  const { projects } = useProject();
  const projName = useMemo(() => {
    const map: Record<string, string> = {};
    projects.forEach((p: Project) => (map[p.id] = p.name));
    return map;
  }, [projects]);
  const projColor = useMemo(() => {
    const map: Record<string, string> = {};
    projects.forEach((p: Project) => (map[p.id] = p.color ?? "#9C9A90"));
    return map;
  }, [projects]);

  const [weekOffset, setWeekOffset] = useState(0);
  const { items: allItems, loaded, openItem, change } = useItems();
  const today = useToday();
  const { wStart, wEnd } = weekRange(weekOffset);
  const within = (day: string | null) => !!day && day >= wStart && day <= wEnd;
  const items = allItems.filter((it) => it.type !== "review");
  const reviews = allItems
    .filter((it) => it.type === "review" && within(it.due_date))
    .sort((a, b) => (a.due_date ?? "").localeCompare(b.due_date ?? ""));
  const done = items.filter((it) => within(completionDate(it)));
  const legacyDone = items.filter(
    (it) =>
      it.status === "done" && !completionDate(it) && itemDates(it).some(within),
  );
  const undone = items.filter(
    (it) => it.status !== "done" && itemDates(it).some(within),
  );
  const linkCount = items.filter(
    (it) => it.type === "link" && within(localDate(new Date(it.created_at))),
  ).length;
  const completedDays = new Set(done.map(completionDate)).size;
  const followUps = items.filter((it) => needsFollowUp(it, today));
  const toPlan = items.filter(
    (it) =>
      it.status !== "done" &&
      !it.routine_id &&
      !isWaiting(it) &&
      !needsFollowUp(it, today) &&
      !(it.focus_date && it.focus_date > today) &&
      ((it.focus_date && it.focus_date <= today) ||
        (it.due_date && it.due_date <= today) ||
        (!it.focus_date && !it.due_date && it.type === "task")),
  );
  const nextMonday = addDays(weekRange(0).wEnd, 1);
  const nextSunday = addDays(nextMonday, 6);
  const nextWeek = items.filter(
    (it) =>
      it.status !== "done" &&
      !!it.focus_date &&
      it.focus_date >= nextMonday &&
      it.focus_date <= nextSunday,
  );
  if (!loaded) return <SystemLine>불러오는 중…</SystemLine>;

  // 프로젝트별 완료 분포
  const dist: Record<string, number> = {};
  done.forEach((it) => {
    const key = it.project_id ?? "__none";
    dist[key] = (dist[key] ?? 0) + 1;
  });
  const distSorted = Object.entries(dist).sort((a, b) => b[1] - a[1]);
  const distMax = Math.max(1, ...distSorted.map(([, n]) => n));

  // 회고 날짜별 그룹
  const revByDay: Record<string, Item[]> = {};
  reviews.forEach((r) => {
    if (r.due_date) (revByDay[r.due_date] ??= []).push(r);
  });

  const weekLabel =
    weekOffset === 0 ? "이번 주" : weekOffset === -1 ? "지난주" : "";

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between">
        <SystemLine>
          {monthDay(wStart)} ~ {monthDay(wEnd)}
          {weekLabel && ` · ${weekLabel}`} 주간 리뷰.
        </SystemLine>
        <div className="flex items-center gap-1">
          <button
            aria-label="이전 주"
            onClick={() => setWeekOffset((w) => w - 1)}
            className="flex h-11 w-11 items-center justify-center rounded text-ink-400 hover:text-signal-600"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          {weekOffset !== 0 && (
            <button
              onClick={() => setWeekOffset(0)}
              className="rounded px-1.5 font-mono text-[11px] text-ink-400 hover:text-signal-600"
            >
              이번 주
            </button>
          )}
          <button
            aria-label="다음 주"
            onClick={() => setWeekOffset((w) => w + 1)}
            disabled={weekOffset >= 0}
            className="flex h-11 w-11 items-center justify-center rounded text-ink-400 hover:text-signal-600 disabled:opacity-30"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {weekOffset === 0 && (
        <section className="rounded-panel border border-signal-400 bg-signal-50/40 p-4">
          <h2 className="text-sm font-medium text-signal-800">다음 주 준비</h2>
          <p className="mt-1 mb-3 text-xs leading-relaxed text-ink-500">
            남은 일을 확인하고 다음 일정을 정하세요. 다음 주로 옮겨도 마감일과
            메모는 유지돼요.
          </p>
          {followUps.length > 0 && (
            <>
              <h3 className="my-2 text-xs text-ink-700">
                확인 날짜가 된 항목 · {followUps.length}
              </h3>
              <ul className="space-y-2">
                {followUps.map((it) => (
                  <WorkflowRow key={it.id} item={it} today={today} action />
                ))}
              </ul>
            </>
          )}
          <h3 className="my-3 text-xs text-ink-700">
            일정을 정할 항목 · {toPlan.length}
          </h3>
          {!toPlan.length && (
            <p className="text-xs text-ink-500">다시 정할 일정이 없어요.</p>
          )}
          <ul className="space-y-2">
            {toPlan.map((it) => (
              <li
                key={it.id}
                className="rounded-card border border-ink-200 bg-ink-0 px-3 py-2"
              >
                <div className="flex items-center gap-2">
                  <ItemMemoButton item={it} onClick={() => openItem(it.id)} />
                  <button
                    onClick={() =>
                      void change(
                        it.id,
                        {
                          fields: { focus_date: nextMonday, status: "active" },
                          workflow: { waiting: false, follow_up_date: null },
                        },
                        "다음 주 월요일로 일정을 정했어요.",
                      )
                    }
                    className="min-h-11 shrink-0 rounded border border-ink-200 px-2 text-xs text-signal-600"
                  >
                    다음 주로
                  </button>
                </div>
                {it.due_date && (
                  <p className="text-xs text-ink-500">마감 {it.due_date}</p>
                )}
              </li>
            ))}
          </ul>
          <details className="mt-3">
            <summary className="cursor-pointer py-2 text-xs text-ink-700">
              다음 주 실행 예정 · {nextWeek.length}개
            </summary>
            <ul className="space-y-2">
              {nextWeek.map((it) => (
                <WorkflowRow key={it.id} item={it} today={today} />
              ))}
            </ul>
          </details>
        </section>
      )}
      {/* 숫자 요약 */}
      <div className="grid grid-cols-3 gap-2">
        {[
          { label: "완료", value: done.length },
          { label: "완료 기록이 있는 날", value: `${completedDays}일` },
          { label: "저장한 링크", value: linkCount },
        ].map((m) => (
          <div
            key={m.label}
            className="rounded-card border-[0.5px] border-ink-200 bg-ink-0 px-4 py-3"
          >
            <p className="font-mono text-[11px] text-ink-400">{m.label}</p>
            <p className="mt-1 font-mono text-[22px] font-medium text-ink-900">
              {m.value}
            </p>
          </div>
        ))}
      </div>

      <p className="text-xs leading-relaxed text-ink-500">
        완료 통계는 실제 완료일 기준이에요. 업데이트 이전 항목 중 완료일이 없는
        기록은 아래에 따로 표시합니다.
      </p>
      {legacyDone.length > 0 && (
        <details>
          <summary className="cursor-pointer py-2 text-xs text-ink-500">
            완료일 미기록 · 이 주에 예정됐던 기존 완료 항목 {legacyDone.length}
            개
          </summary>
          <ul>
            {legacyDone.map((it) => (
              <li key={it.id}>
                <ItemMemoButton item={it} onClick={() => openItem(it.id)} />
              </li>
            ))}
          </ul>
        </details>
      )}
      {/* 프로젝트별 분포 */}
      <div>
        <p className="mb-2 font-mono text-[11px] tracking-wide text-ink-400">
          프로젝트별 완료
        </p>
        {distSorted.length === 0 ? (
          <p className="font-mono text-[12px] text-ink-400">
            이번 주 완료 항목 없음
          </p>
        ) : (
          <div className="flex flex-col gap-1.5">
            {distSorted.map(([key, n]) => {
              const name =
                key === "__none" ? "미지정" : (projName[key] ?? "미지정");
              const color =
                key === "__none" ? "#CBC9C1" : (projColor[key] ?? "#9C9A90");
              return (
                <div key={key} className="flex items-center gap-2">
                  <span className="w-24 shrink-0 truncate text-sm text-ink-700">
                    {name}
                  </span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-ink-100">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${(n / distMax) * 100}%`,
                        background: color,
                      }}
                    />
                  </div>
                  <span className="w-6 shrink-0 text-right font-mono text-[12px] text-ink-500">
                    {n}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 완료한 것 */}
      {done.length > 0 && (
        <div>
          <p className="mb-2 font-mono text-[11px] tracking-wide text-ink-400">
            완료한 것 · {done.length}개
          </p>
          <ul className="flex flex-col gap-1.5">
            {[...done]
              .sort((a, b) =>
                (a.focus_date ?? a.due_date ?? "").localeCompare(
                  b.focus_date ?? b.due_date ?? "",
                ),
              )
              .map((it) => (
                <li
                  key={it.id}
                  className="flex items-center gap-2 rounded-card border-[0.5px] border-ink-200 bg-ink-0 px-3.5 py-2 text-sm"
                >
                  <CircleCheck className="h-4 w-4 shrink-0 text-success" />
                  <span className="shrink-0 font-mono text-[10px] text-ink-400">
                    {monthDay(completionDate(it) ?? wStart)}
                  </span>
                  <ItemMemoButton item={it} onClick={() => openItem(it.id)} />
                  {it.project_id && projName[it.project_id] && (
                    <span className="shrink-0 rounded-full bg-signal-50 px-2 py-0.5 font-mono text-[10px] text-signal-800">
                      {projName[it.project_id]}
                    </span>
                  )}
                </li>
              ))}
          </ul>
        </div>
      )}

      {/* 이번 주 회고 */}
      <div>
        <p className="mb-2 font-mono text-[11px] tracking-wide text-ink-400">
          이번 주 회고 · {reviews.length}개
        </p>
        {reviews.length === 0 ? (
          <p className="font-mono text-[12px] text-ink-400">남긴 회고 없음</p>
        ) : (
          <div className="rounded-panel border-[0.5px] border-ink-200 bg-ink-0 p-4">
            <div className="flex flex-col gap-3">
              {Object.entries(revByDay).map(([day, list]) => (
                <div key={day}>
                  <p className="mb-1 font-mono text-[10px] text-ink-400">
                    {monthDay(day)}
                  </p>
                  <ul className="flex flex-col gap-1">
                    {list.map((r) => (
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
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 못 끝낸 것 */}
      {undone.length > 0 && (
        <div>
          <p className="mb-2 font-mono text-[11px] tracking-wide text-ink-400">
            못 끝낸 것 · {undone.length}개
          </p>
          <ul className="flex flex-col gap-1.5">
            {undone.map((it) => (
              <li
                key={it.id}
                className="flex items-center gap-2 rounded-card border-[0.5px] border-ink-200 bg-ink-0 px-3.5 py-2 text-sm text-ink-700"
              >
                <ItemMemoButton item={it} onClick={() => openItem(it.id)} />
                {it.project_id && projName[it.project_id] && (
                  <span className="shrink-0 rounded-full bg-signal-50 px-2 py-0.5 font-mono text-[10px] text-signal-800">
                    {projName[it.project_id]}
                  </span>
                )}
              </li>
            ))}
          </ul>
          <p className="mt-2 font-mono text-[11px] text-ink-400">
            제목을 눌러 실행 예정일·대기·다시 확인 날짜를 정할 수 있어요.
          </p>
        </div>
      )}
    </div>
  );
}
