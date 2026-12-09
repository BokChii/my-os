"use client";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { enrichLink } from "@/lib/enrich";

export default function Save() {
  const [msg, setMsg] = useState("저장 중…");

  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    (async () => {
      const params = new URLSearchParams(location.search);
      const url = params.get("url");
      const title = params.get("title");
      if (!url) {
        setMsg("URL이 없어요");
        return;
      }
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        setMsg("로그인이 필요해요. 앱에서 먼저 로그인하세요.");
        return;
      }
      const { data, error } = await supabase
        .from("items")
        .insert({
          user_id: user.id,
          type: "link",
          title: title || url,
          url,
          status: "inbox",
          metadata: { read_state: "unread" },
        })
        .select("id")
        .single();
      if (error || !data) {
        setMsg("저장하지 못했어요. 이 창을 새로고침해서 다시 시도해주세요.");
        return;
      }
      if (data) enrichLink(data.id, url, { read_state: "unread" });
      setMsg("저장됨 ✓");
      setTimeout(() => window.close(), 900);
    })();
  }, []);

  return (
    <main className="grid min-h-screen place-items-center bg-ink-50 px-4">
      <p className="font-mono text-[13px] text-ink-500">
        <span className="text-signal-400">›</span> {msg}
      </p>
    </main>
  );
}
