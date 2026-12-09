"use client";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { addDays } from "@/lib/dates";
import { todayGroups } from "@/lib/item-workflow";
import { useItems } from "./item-workspace";

/** Always calculate completion from all projects, including after undo/new tasks. */
export function DailyProgress({ today }: { today: string }) {
  const { items, loaded, userId, reportError } = useItems();
  const [streak, setStreak] = useState(0);
  const queue = useRef(Promise.resolve());
  const all = todayGroups(items, today);
  const cleared =
    !all.todos.length && !all.followUp.length && all.done.length > 0;
  useEffect(() => {
    if (!loaded) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      queue.current = queue.current
        .then(async () => {
          if (cancelled) return;
          const saved = await supabase
            .from("daily_logs")
            .upsert(
              { user_id: userId, log_date: today, cleared },
              { onConflict: "user_id,log_date" },
            );
          if (saved.error) {
            reportError(
              "항목은 저장됐지만 오늘의 완료 기록을 갱신하지 못했어요.",
            );
            return;
          }
          const logs = await supabase
            .from("daily_logs")
            .select("log_date,cleared")
            .eq("user_id", userId)
            .order("log_date", { ascending: false })
            .limit(366);
          if (logs.error || cancelled) return;
          const dates = new Set(
            logs.data.filter((l) => l.cleared).map((l) => l.log_date),
          );
          let day = dates.has(today) ? today : addDays(today, -1);
          let count = 0;
          while (dates.has(day)) {
            count++;
            day = addDays(day, -1);
          }
          setStreak(count);
        })
        .catch(() => {
          if (!cancelled)
            reportError("완료 기록을 갱신하지 못했어요. 새로고침해주세요.");
        });
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [loaded, cleared, today, userId, reportError]);
  return cleared ? (
    <p className="mt-1 text-xs text-success">
      오늘 할 일을 마쳤어요.{streak > 0 ? ` ${streak}일 연속.` : ""}
    </p>
  ) : null;
}
