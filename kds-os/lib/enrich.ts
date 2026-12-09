import { supabase } from "@/lib/supabase/client";
import { changeItem } from "./item-workflow";
import type { Item } from "@/types/db";

export async function enrichLink(
  id: string,
  url: string,
  _existing: Item["metadata"] = {},
) {
  void _existing;
  try {
    const [
      {
        data: { user },
      },
      response,
    ] = await Promise.all([
      supabase.auth.getUser(),
      fetch(`/api/link-meta?url=${encodeURIComponent(url)}`),
    ]);
    if (!user || !response.ok) return null;
    const meta = await response.json();
    const fields = Object.fromEntries(
      ["title", "description", "image", "site_name"]
        .filter((key) => typeof meta[key] === "string")
        .map((key) => [key, meta[key]]),
    );
    await changeItem(supabase, user.id, id, { workflow: fields });
    return meta;
  } catch {
    return null;
  }
}
