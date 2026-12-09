import assert from "node:assert/strict";
import { test } from "node:test";
import { execFileSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";
import {
  changeItem,
  undoChange,
  todayGroups,
  itemDates,
  completionDate,
  loadWorkspaceItems,
} from "../lib/item-workflow.ts";
import { addDays, weekRange, validDate } from "../lib/dates.ts";

const base = {
  id: "task-1",
  user_id: "user-1",
  title: "견적 확인",
  type: "task",
  status: "active",
  focus_date: "2026-12-08",
  due_date: "2026-12-10",
  project_id: null,
  start_at: null,
  end_at: null,
  is_archived: false,
  metadata: {
    memos: [{ id: "memo-1", body: "첫 메모" }],
    read_state: "unread",
  },
};
function fixture(initial = base, options = {}) {
  let row = structuredClone(initial);
  let writes = 0;
  const requests = [];
  const client = createClient("https://workflow.example.test", "test-anon", {
    auth: { persistSession: false },
    global: {
      fetch: async (input, init) => {
        const url = new URL(input);
        const method = init?.method ?? "GET";
        requests.push({ method, url });
        assert.equal(url.searchParams.get("user_id"), "eq.user-1");
        assert.equal(url.searchParams.get("id"), "eq.task-1");
        if (method === "GET") {
          if (options.readError)
            return Response.json({ message: "denied" }, { status: 403 });
          return Response.json(row);
        }
        writes++;
        if (options.writeError)
          return Response.json({ message: "denied" }, { status: 403 });
        if (writes === 1 && options.concurrent)
          row = { ...row, ...options.concurrent };
        if (options.conflict) return Response.json([]);
        for (const [key, predicate] of url.searchParams) {
          if (["id", "user_id", "select"].includes(key)) continue;
          const expected =
            predicate === "is.null"
              ? null
              : key === "metadata"
                ? JSON.parse(predicate.slice(3))
                : predicate.slice(3);
          const actual = row[key] ?? null;
          if (
            key === "metadata"
              ? JSON.stringify(actual) !== JSON.stringify(expected)
              : String(actual) !== String(expected)
          )
            return Response.json([]);
        }
        row = { ...row, ...JSON.parse(init.body) };
        return Response.json([row]);
      },
    },
  });
  return { client, row: () => row, writes: () => writes, requests };
}

test("early morning Korean calendar dates and DST use local dates", () => {
  const path = new URL("../lib/dates.ts", import.meta.url).href;
  const code = `import {localDate,addDays} from '${path}'; console.log(localDate(new Date('2026-12-08T15:30:00Z'))); console.log(addDays('2026-03-08',1));`;
  const run = (TZ) =>
    execFileSync(
      process.execPath,
      ["--experimental-strip-types", "--input-type=module", "-e", code],
      { env: { ...process.env, TZ }, encoding: "utf8" },
    )
      .trim()
      .split(/\r?\n/);
  assert.deepEqual(run("Asia/Seoul"), ["2026-12-09", "2026-03-09"]);
  assert.deepEqual(run("America/Los_Angeles"), ["2026-12-08", "2026-03-09"]);
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.deepEqual(weekRange(0, "2026-12-09"), {
    start: "2026-12-07",
    end: "2026-12-13",
  });
  assert.equal(validDate("2026-02-30"), false);
});

test("Today includes due-only overdue items and keeps waiting/followups distinct", () => {
  const items = [
    { ...base, id: "today", focus_date: "2026-12-09" },
    { ...base, id: "due-only", focus_date: null, due_date: "2026-12-08" },
    {
      ...base,
      id: "waiting",
      metadata: { waiting: true, follow_up_date: "2026-12-10" },
    },
    {
      ...base,
      id: "followup",
      focus_date: "2026-12-09",
      metadata: { waiting: true, follow_up_date: "2026-12-09" },
    },
    {
      ...base,
      id: "active-followup",
      focus_date: "2026-12-09",
      metadata: { follow_up_date: "2026-12-08" },
    },
    { ...base, id: "done", status: "done", focus_date: "2026-12-09" },
    { ...base, id: "archived", is_archived: true },
    { ...base, id: "review", type: "review" },
  ];
  const g = todayGroups(items, "2026-12-09");
  assert.deepEqual(
    g.todos.map((i) => i.id),
    ["today"],
  );
  assert.deepEqual(
    g.overdue.map((i) => i.id),
    ["due-only"],
  );
  assert.deepEqual(
    g.waiting.map((i) => i.id),
    ["waiting"],
  );
  assert.deepEqual(
    g.followUp.map((i) => i.id),
    ["followup", "active-followup"],
  );
  assert.deepEqual(
    g.done.map((i) => i.id),
    ["done"],
  );
});

test("calendar deduplicates execution, deadline and follow-up on the same date", () => {
  assert.deepEqual(
    itemDates({
      ...base,
      focus_date: "2026-12-09",
      due_date: "2026-12-09",
      metadata: { follow_up_date: "2026-12-09" },
    }),
    ["2026-12-09"],
  );
});

test("scheduling preserves deadline, memos and records date history", async () => {
  const f = fixture();
  const result = await changeItem(f.client, "user-1", "task-1", {
    fields: { focus_date: "2026-12-14" },
  });
  assert.equal(result.after.due_date, "2026-12-10");
  assert.deepEqual(result.after.metadata.memos, base.metadata.memos);
  assert.equal(result.after.metadata.read_state, "unread");
  assert.equal(result.after.metadata.schedule_history[0].from, "2026-12-08");
});

test("waiting with follow-up survives reload without changing legacy status enum", async () => {
  const f = fixture();
  await changeItem(f.client, "user-1", "task-1", {
    workflow: {
      waiting: true,
      follow_up_date: "2026-12-11",
      next_action: "회신 확인",
    },
  });
  assert.equal(f.row().status, "active");
  assert.equal(f.row().metadata.waiting, true);
  assert.equal(f.row().metadata.follow_up_date, "2026-12-11");
  assert.deepEqual(f.row().metadata.memos, base.metadata.memos);
});

test("completion has an actual timestamp; undo restores waiting and its reminder", async () => {
  const f = fixture({
    ...base,
    metadata: { ...base.metadata, waiting: true, follow_up_date: "2026-12-11" },
  });
  const result = await changeItem(f.client, "user-1", "task-1", {
    fields: { status: "done" },
  });
  assert.equal(result.after.metadata.waiting, false);
  assert.equal(result.after.metadata.follow_up_date, null);
  assert.ok(completionDate(result.after));
  await changeItem(
    f.client,
    "user-1",
    "task-1",
    undoChange(result.before, result.after),
    result.after,
  );
  assert.equal(f.row().status, "active");
  assert.equal(f.row().metadata.waiting, true);
  assert.equal(f.row().metadata.follow_up_date, "2026-12-11");
  assert.equal(completionDate(f.row()), null);
});

test("undo reopening restores original completed timestamp, not the time of undo", async () => {
  const f = fixture({
    ...base,
    status: "done",
    metadata: { completed_at: "2026-11-02T12:00:00.000Z" },
  });
  const result = await changeItem(f.client, "user-1", "task-1", {
    fields: { status: "active" },
  });
  await changeItem(
    f.client,
    "user-1",
    "task-1",
    undoChange(result.before, result.after),
    result.after,
  );
  assert.equal(f.row().metadata.completed_at, "2026-11-02T12:00:00.000Z");
});

test("legacy done items do not invent a completion date", () =>
  assert.equal(completionDate({ ...base, status: "done" }), null));

test("concurrent memo additions survive detail edits and link metadata updates", async () => {
  const f = fixture(base, {
    concurrent: {
      metadata: {
        ...base.metadata,
        memos: [...base.metadata.memos, { id: "new", body: "다른 창" }],
      },
    },
  });
  const result = await changeItem(
    f.client,
    "user-1",
    "task-1",
    { fields: { title: "제목 수정" }, workflow: { read_state: "read" } },
    base,
  );
  assert.equal(result.after.metadata.memos.length, 2);
  assert.equal(result.after.metadata.read_state, "read");
  assert.equal(f.writes(), 2);
});

test("same-field concurrent edits fail without silently replacing another tab", async () => {
  const f = fixture(base, { concurrent: { title: "다른 창 제목" } });
  await assert.rejects(
    changeItem(
      f.client,
      "user-1",
      "task-1",
      { fields: { title: "내 제목" } },
      base,
    ),
    /다른 창/,
  );
  assert.equal(f.row().title, "다른 창 제목");
});

test("archive and undo preserve notes and restore visibility", async () => {
  const f = fixture();
  const result = await changeItem(f.client, "user-1", "task-1", {
    fields: { is_archived: true },
  });
  await changeItem(
    f.client,
    "user-1",
    "task-1",
    undoChange(result.before, result.after),
    result.after,
  );
  assert.equal(f.row().is_archived, false);
  assert.deepEqual(f.row().metadata.memos, base.metadata.memos);
});

test("undo refuses to overwrite later changes to the affected field", async () => {
  const f = fixture();
  const first = await changeItem(f.client, "user-1", "task-1", {
    fields: { focus_date: "2026-12-14" },
  });
  await changeItem(f.client, "user-1", "task-1", {
    fields: { focus_date: "2026-12-15" },
  });
  await assert.rejects(
    changeItem(
      f.client,
      "user-1",
      "task-1",
      undoChange(first.before, first.after),
      first.after,
    ),
    /다른 창/,
  );
  assert.equal(f.row().focus_date, "2026-12-15");
});

test("failed writes and unauthenticated requests never change data", async () => {
  for (const options of [
    { readError: true },
    { writeError: true },
    { conflict: true },
  ]) {
    const f = fixture(base, options);
    await assert.rejects(
      changeItem(f.client, "user-1", "task-1", { fields: { title: "실패" } }),
    );
    assert.equal(f.row().title, base.title);
    assert.ok(f.writes() <= 4);
  }
  const f = fixture();
  await assert.rejects(
    changeItem(f.client, "", "task-1", { fields: { title: "실패" } }),
  );
  assert.equal(f.requests.length, 0);
});

test("invalid title/date is rejected before a database request", async () => {
  const f = fixture();
  for (const fields of [
    { title: "  " },
    { due_date: "2026-02-30" },
    { focus_date: "not-a-date" },
  ]) {
    await assert.rejects(changeItem(f.client, "user-1", "task-1", { fields }));
  }
  assert.equal(f.requests.length, 0);
});

test("workspace pagination includes items beyond Supabase's first 1000 rows", async () => {
  let reads = 0;
  const client = createClient("https://workflow.example.test", "test-anon", {
    auth: { persistSession: false },
    global: {
      fetch: async (input) => {
        const url = new URL(input);
        reads++;
        assert.equal(url.searchParams.get("user_id"), "eq.user-1");
        assert.equal(url.searchParams.get("is_archived"), "eq.false");
        const offset = Number(url.searchParams.get("offset") ?? 0);
        return Response.json(
          Array.from({ length: offset ? 3 : 1000 }, (_, i) => ({
            ...base,
            id: String(offset + i),
          })),
        );
      },
    },
  });
  const items = await loadWorkspaceItems(client, "user-1");
  assert.equal(reads, 2);
  assert.equal(items.length, 1003);
  assert.equal(items.at(-1).id, "1002");
});

test("legacy null metadata supports workflow fields without migration", async () => {
  const f = fixture({ ...base, metadata: null });
  const result = await changeItem(f.client, "user-1", "task-1", { workflow: { waiting: true } });
  assert.equal(result.after.metadata.waiting, true);
});
test("time validation rejects reversed or invalid intervals without a write", async () => {
  const f = fixture();
  await assert.rejects(changeItem(f.client, "user-1", "task-1", { fields: { start_at: "2026-12-09T03:00:00Z", end_at: "2026-12-09T02:00:00Z" } }), /종료 시간/);
  await assert.rejects(changeItem(f.client, "user-1", "task-1", { fields: { start_at: "invalid" } }), /올바른 시간/);
  assert.equal(f.writes(), 0);
});
