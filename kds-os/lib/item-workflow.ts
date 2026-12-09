import type { SupabaseClient } from "@supabase/supabase-js";
import type { Item } from "../types/db";
import { localDate, validDate } from "./dates.ts";

export type ItemFields = Partial<
  Pick<
    Item,
    | "title"
    | "content"
    | "is_favorite"
    | "project_id"
    | "focus_date"
    | "due_date"
    | "status"
    | "is_archived"
    | "focus_rank"
    | "start_at"
    | "end_at"
  >
>;
export type WorkflowFields = Partial<
  Pick<
    Item["metadata"],
    | "waiting"
    | "follow_up_date"
    | "next_action"
    | "completed_at"
    | "read_state"
    | "title"
    | "description"
    | "image"
    | "site_name"
    | "variables"
  >
>;
export type ItemChange = { fields?: ItemFields; workflow?: WorkflowFields };

export function isWaiting(item: Item) {
  return item.status !== "done" && !!item.metadata?.waiting;
}
export function needsFollowUp(item: Item, today: string) {
  return (
    item.status !== "done" &&
    !!item.metadata?.follow_up_date &&
    item.metadata.follow_up_date <= today
  );
}
export function itemDates(item: Item) {
  return [
    ...new Set(
      [
        item.focus_date,
        item.due_date,
        item.status !== "done" ? item.metadata?.follow_up_date : null,
      ].filter((d): d is string => !!d),
    ),
  ];
}
export function completionDate(item: Item) {
  if (item.status !== "done" || !item.metadata?.completed_at) return null;
  return localDate(new Date(item.metadata.completed_at));
}
export function todayGroups(items: Item[], today: string) {
  const usable = items.filter((i) => !i.is_archived && i.type !== "review");
  const scheduled = (i: Item) => i.focus_date === today || i.due_date === today;
  const followUp = usable.filter((i) => needsFollowUp(i, today));
  const waiting = usable.filter(
    (i) => isWaiting(i) && !needsFollowUp(i, today),
  );
  const todos = usable.filter(
    (i) =>
      i.status !== "done" &&
      !isWaiting(i) &&
      !needsFollowUp(i, today) &&
      scheduled(i),
  );
  const done = usable.filter(
    (i) => i.status === "done" && (scheduled(i) || completionDate(i) === today),
  );
  const overdue = usable.filter(
    (i) =>
      i.status !== "done" &&
      !isWaiting(i) &&
      !scheduled(i) &&
      !needsFollowUp(i, today) &&
      ((!!i.due_date && i.due_date < today) ||
        (!i.routine_id && !!i.focus_date && i.focus_date < today)),
  );
  return { todos, done, overdue, followUp, waiting };
}

export async function loadWorkspaceItems(
  client: SupabaseClient,
  userId: string,
): Promise<Item[]> {
  if (!userId) throw new Error("다시 로그인해주세요.");
  const items: Item[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await client
      .from("items")
      .select("*")
      .eq("user_id", userId)
      .eq("is_archived", false)
      .order("id")
      .range(offset, offset + 999);
    if (error)
      throw new Error(
        "항목을 불러오지 못했어요. 연결 상태를 확인하고 다시 시도해주세요.",
      );
    items.push(...(data as Item[]));
    if (data.length < 1000) return items;
  }
}

export async function loadItem(
  client: SupabaseClient,
  userId: string,
  id: string,
): Promise<Item> {
  if (!userId) throw new Error("다시 로그인해주세요.");
  const { data, error } = await client
    .from("items")
    .select("*")
    .eq("user_id", userId)
    .eq("id", id)
    .single();
  if (error || !data)
    throw new Error(
      "항목을 불러오지 못했어요. 연결 상태를 확인하고 다시 시도해주세요.",
    );
  return data as Item;
}

const same = (a: unknown, b: unknown) =>
  JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** Only changed fields are written; JSONB compare-and-swap preserves concurrent memos. */
export async function changeItem(
  client: SupabaseClient,
  userId: string,
  id: string,
  change: ItemChange,
  expected?: Item,
) {
  const fields = { ...change.fields };
  if (fields.title !== undefined) {
    fields.title = fields.title.trim();
    if (!fields.title || fields.title.length > 500)
      throw new Error("제목은 1~500자로 입력해주세요.");
  }
  const workflow = { ...change.workflow };
  for (const date of [
    fields.focus_date,
    fields.due_date,
    workflow.follow_up_date,
  ]) {
    if (date !== undefined && date !== null && !validDate(date))
      throw new Error("올바른 날짜를 입력해주세요.");
  }
  if ((workflow.next_action?.length ?? 0) > 500)
    throw new Error("다음 행동은 500자 이내로 입력해주세요.");
  for (let attempt = 0; attempt < 4; attempt++) {
    const before = await loadItem(client, userId, id);
    if (before.is_archived && fields.is_archived !== false)
      throw new Error("이미 보관된 항목이에요. 목록을 새로고침해주세요.");
    if (expected) {
      for (const key of Object.keys(fields) as (keyof ItemFields)[]) {
        if (
          !same(before[key], expected[key]) &&
          !same(before[key], fields[key])
        )
          throw new Error(
            "다른 창에서 이 항목을 변경했어요. 닫았다가 다시 열어 확인해주세요.",
          );
      }
      for (const key of Object.keys(workflow) as (keyof WorkflowFields)[]) {
        if (
          !same(before.metadata?.[key], expected.metadata?.[key]) &&
          !same(before.metadata?.[key], workflow[key])
        )
          throw new Error(
            "다른 창에서 이 항목을 변경했어요. 닫았다가 다시 열어 확인해주세요.",
          );
      }
    }
    if (fields.start_at !== undefined || fields.end_at !== undefined) {
      const start =
        fields.start_at === undefined ? before.start_at : fields.start_at;
      const end = fields.end_at === undefined ? before.end_at : fields.end_at;
      if (
        (start && Number.isNaN(Date.parse(start))) ||
        (end && Number.isNaN(Date.parse(end)))
      )
        throw new Error("올바른 시간을 입력해주세요.");
      if (start && end && Date.parse(end) < Date.parse(start))
        throw new Error("종료 시간은 시작 시간보다 늦게 지정해주세요.");
    }
    const meta = { ...before.metadata, ...workflow };
    if (fields.status === "done" && before.status !== "done") {
      meta.completed_at =
        workflow.completed_at === undefined
          ? new Date().toISOString()
          : workflow.completed_at;
      meta.waiting = workflow.waiting === undefined ? false : workflow.waiting;
      meta.follow_up_date =
        workflow.follow_up_date === undefined ? null : workflow.follow_up_date;
    } else if (
      fields.status &&
      fields.status !== "done" &&
      before.status === "done"
    ) {
      meta.completed_at = workflow.completed_at ?? null;
    }
    if (
      fields.focus_date !== undefined &&
      fields.focus_date !== before.focus_date
    ) {
      meta.schedule_history = [
        ...(before.metadata?.schedule_history ?? []),
        {
          from: before.focus_date,
          to: fields.focus_date,
          at: new Date().toISOString(),
        },
      ].slice(-100);
    }
    // Detect edits to both metadata and the actual fields being changed.
    let query = client
      .from("items")
      .update({ ...fields, metadata: meta })
      .eq("id", id)
      .eq("user_id", userId);
    query =
      before.metadata == null
        ? query.is("metadata", null)
        : query.eq("metadata", JSON.stringify(before.metadata));
    for (const key of new Set([
      ...Object.keys(fields),
      "status",
      "is_archived",
    ])) {
      const value = before[key as keyof Item];
      query = value == null ? query.is(key, null) : query.eq(key, value);
    }
    const { data, error } = await query.select("*");
    if (error)
      throw new Error(
        "저장하지 못했어요. 입력 내용은 유지되니 다시 시도해주세요.",
      );
    if (data?.length) return { before, after: data[0] as Item };
  }
  throw new Error("다른 창에서 변경 중이에요. 잠시 후 다시 시도해주세요.");
}

export function undoChange(before: Item, after: Item): ItemChange {
  const fields: ItemFields = {};
  for (const key of [
    "status",
    "content",
    "is_favorite",
    "is_archived",
    "focus_date",
    "due_date",
    "project_id",
    "title",
    "focus_rank",
    "start_at",
    "end_at",
  ] as const) {
    if (!same(before[key], after[key]))
      Object.assign(fields, { [key]: before[key] });
  }
  const workflow: WorkflowFields = {};
  for (const key of [
    "waiting",
    "follow_up_date",
    "next_action",
    "completed_at",
    "read_state",
    "variables",
  ] as const) {
    if (!same(before.metadata?.[key], after.metadata?.[key]))
      Object.assign(workflow, { [key]: before.metadata?.[key] ?? null });
  }
  return { fields, workflow };
}
