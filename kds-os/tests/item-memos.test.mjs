import assert from "node:assert/strict";
import { test } from "node:test";
import { createClient } from "@supabase/supabase-js";
import { appendItemMemo, getItemMemos, loadItemMetadata } from "../lib/item-memos.ts";

const memo = (id, body = id) => ({ id, body, created_at: "2026-12-09T07:00:00.000Z" });

// Exercise the real Supabase query builder against an in-memory PostgREST transport.
function fixture(initial = {}, options = {}) {
  let metadata = structuredClone(initial);
  let patches = 0;
  let reads = 0;
  const requests = [];
  const client = createClient("https://memos.example.test", "test-anon-key", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (input, init) => {
        const url = new URL(input);
        const method = init?.method ?? "GET";
        requests.push({ method, url });
        assert.equal(url.pathname, "/rest/v1/items");
        assert.equal(url.searchParams.get("id"), "eq.item-1");
        assert.equal(url.searchParams.get("user_id"), "eq.user-1");
        assert.equal(url.searchParams.get("is_archived"), "eq.false");
        if (method === "GET") {
          reads++;
          if (options.readError) return Response.json({ message: "denied" }, { status: 403 });
          return Response.json({ metadata: structuredClone(metadata) });
        }
        assert.equal(method, "PATCH");
        patches++;
        if (options.writeError) return Response.json({ message: "denied" }, { status: 403 });
        if (options.concurrent && patches === 1) metadata = options.concurrent;
        if (options.alwaysConflict) return Response.json([]);
        const predicate = url.searchParams.get("metadata");
        const expected = predicate === "is.null" ? null : JSON.parse(predicate.slice(3));
        if (JSON.stringify(expected) !== JSON.stringify(metadata)) return Response.json([]);
        const payload = JSON.parse(init.body);
        assert.deepEqual(Object.keys(payload), ["metadata"], "completion/date/content fields must be untouched");
        metadata = payload.metadata;
        if (options.loseResponse && patches === 1) return Response.json({ message: "connection interrupted" }, { status: 503 });
        return Response.json([{ id: "item-1" }]);
      },
    },
  });
  return { client, requests, metadata: () => metadata, patches: () => patches, reads: () => reads };
}

test("reading an item does not write and legacy items start with no memos", async () => {
  const f = fixture(null);
  assert.deepEqual(getItemMemos(await loadItemMetadata(f.client, "item-1", "user-1")), []);
  assert.equal(f.patches(), 0);
});

test("multiple memos persist in order without replacing unrelated metadata", async () => {
  const f = fixture({ summary: "기존 내용", custom: { preserve: true } });
  await appendItemMemo(f.client, "item-1", "user-1", memo("first", "  담당자 답변 대기\n내일 다시 확인  "));
  const result = await appendItemMemo(f.client, "item-1", "user-1", memo("second"));
  assert.deepEqual(result.memos.map((m) => m.id), ["first", "second"]);
  assert.equal(result.memos[0].body, "담당자 답변 대기\n내일 다시 확인");
  assert.equal(result.summary, "기존 내용");
  assert.deepEqual(result.custom, { preserve: true });
  assert.deepEqual(await loadItemMetadata(f.client, "item-1", "user-1"), result);
});

test("a null metadata value can receive its first memo", async () => {
  const f = fixture(null);
  await appendItemMemo(f.client, "item-1", "user-1", memo("first"));
  assert.equal(f.metadata().memos.length, 1);
  assert.equal(f.requests[1].url.searchParams.get("metadata"), "is.null");
});

test("concurrent saves keep the other tab's memo and metadata", async () => {
  const f = fixture({}, { concurrent: { summary: "changed", memos: [memo("other-tab")] } });
  const result = await appendItemMemo(f.client, "item-1", "user-1", memo("this-tab"));
  assert.deepEqual(result.memos.map((m) => m.id), ["other-tab", "this-tab"]);
  assert.equal(result.summary, "changed");
  assert.equal(f.patches(), 2);
});

test("retrying after a lost save response does not duplicate the memo", async () => {
  const f = fixture({}, { loseResponse: true });
  const entry = memo("same-request");
  await assert.rejects(appendItemMemo(f.client, "item-1", "user-1", entry), /저장하지 못했어요/);
  const result = await appendItemMemo(f.client, "item-1", "user-1", entry);
  assert.equal(result.memos.length, 1);
  assert.equal(f.patches(), 1);
});

test("blank and oversized input is rejected before contacting the database", async () => {
  const f = fixture();
  for (const body of [" \n ", "가".repeat(5001)]) {
    await assert.rejects(appendItemMemo(f.client, "item-1", "user-1", memo("invalid", body)), /입력해주세요/);
  }
  assert.equal(f.reads(), 0);
});

test("load and permission failures do not overwrite saved memos", async () => {
  for (const options of [{ readError: true }, { writeError: true }]) {
    const initial = { memos: [memo("existing")] };
    const f = fixture(initial, options);
    await assert.rejects(appendItemMemo(f.client, "item-1", "user-1", memo("new")));
    assert.deepEqual(f.metadata(), initial);
  }
});

test("missing authentication does not issue a database request", async () => {
  const f = fixture();
  await assert.rejects(appendItemMemo(f.client, "item-1", "", memo("new")), /로그인/);
  assert.equal(f.reads(), 0);
});

test("persistent conflicts terminate with an actionable error", async () => {
  const f = fixture({}, { alwaysConflict: true });
  await assert.rejects(appendItemMemo(f.client, "item-1", "user-1", memo("new")), /다른 창/);
  assert.equal(f.patches(), 4);
  assert.deepEqual(f.metadata(), {});
});
