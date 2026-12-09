import type { SupabaseClient } from "@supabase/supabase-js";
import type { Item, ItemMemo } from "../types/db";

type Metadata = Item["metadata"] | null;
export const MEMO_MAX_LENGTH = 5000;

export function getItemMemos(metadata: Metadata): ItemMemo[] {
  return metadata?.memos ?? [];
}

export async function loadItemMetadata(
  client: SupabaseClient,
  itemId: string,
  userId: string,
): Promise<Metadata> {
  if (!userId) throw new Error("로그인이 필요해요. 다시 로그인해주세요.");
  const { data, error } = await client
    .from("items")
    .select("metadata")
    .eq("id", itemId)
    .eq("user_id", userId)
    .eq("is_archived", false)
    .single();
  if (error || !data) {
    throw new Error("메모를 불러오지 못했어요. 연결 상태와 로그인 상태를 확인해주세요.");
  }
  return data.metadata as Metadata;
}

export async function appendItemMemo(
  client: SupabaseClient,
  itemId: string,
  userId: string,
  memo: ItemMemo,
): Promise<Item["metadata"]> {
  const body = memo.body.trim();
  if (!body || body.length > MEMO_MAX_LENGTH) {
    throw new Error(`메모는 1~${MEMO_MAX_LENGTH.toLocaleString()}자로 입력해주세요.`);
  }

  // Compare-and-swap the JSONB value: another tab's additions must not be lost.
  // Keep the same memo ID on retries, including a response lost after a commit.
  for (let attempt = 0; attempt < 4; attempt++) {
    const current = await loadItemMetadata(client, itemId, userId);
    const memos = getItemMemos(current);
    if (memos.some((entry) => entry.id === memo.id)) return current!;
    const next = { ...current, memos: [...memos, { ...memo, body }] };
    let query = client
      .from("items")
      .update({ metadata: next })
      .eq("id", itemId)
      .eq("user_id", userId)
      .eq("is_archived", false);
    query = current === null
      ? query.is("metadata", null)
      : query.eq("metadata", JSON.stringify(current));
    const { data, error } = await query.select("id");
    if (error) throw new Error("메모를 저장하지 못했어요. 입력한 내용은 남아 있으니 다시 시도해주세요.");
    if (data?.length) return next;
  }
  throw new Error("다른 창에서 항목이 변경되었어요. 잠시 후 다시 저장해주세요.");
}
