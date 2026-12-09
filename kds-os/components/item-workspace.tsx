"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import type { Item, Project } from "@/types/db";
import { supabase } from "@/lib/supabase/client";
import {
  changeItem,
  loadWorkspaceItems,
  undoChange,
  type ItemChange,
} from "@/lib/item-workflow";
import { ItemDetail, type DetailDraft } from "./item-detail";

type Workspace = {
  items: Item[];
  loaded: boolean;
  userId: string;
  projects: Project[];
  openItem: (id: string) => void;
  refresh: () => Promise<void>;
  change: (
    id: string,
    value: ItemChange,
    message?: string,
    expected?: Item,
  ) => Promise<Item | null>;
  reportError: (message: string) => void;
};
const Context = createContext<Workspace | null>(null);
export function useItems() {
  const value = useContext(Context);
  if (!value) throw new Error("ItemWorkspace is required");
  return value;
}

export function ItemWorkspace({
  userId,
  projects,
  children,
}: {
  userId: string;
  projects: Project[];
  children: React.ReactNode;
}) {
  const [items, setItems] = useState<Item[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [notice, setNotice] = useState<{
    message: string;
    before: Item;
    after: Item;
  } | null>(null);
  const [undoing, setUndoing] = useState(false);
  const pending = useRef(new Set<string>());
  const generation = useRef(0);
  const [drafts, setDrafts] = useState<Record<string, DetailDraft | undefined>>(
    {},
  );
  const [memoDrafts, setMemoDrafts] = useState<Record<string, string>>({});
  const openItem = useCallback((id: string) => setSelected(id), []);
  const refresh = useCallback(async () => {
    const ticket = ++generation.current;
    try {
      const next = await loadWorkspaceItems(supabase, userId);
      if (ticket !== generation.current) return;
      setItems(next);
      setLoadError("");
      setLoaded(true);
    } catch (e) {
      if (ticket === generation.current)
        setLoadError(e instanceof Error ? e.message : "불러오지 못했어요.");
    }
  }, [userId]);
  useEffect(() => {
    // Initial asynchronous database read; state changes only after the response.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
  }, [refresh]);
  useEffect(() => {
    const onFocus = () => {
      void refresh();
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [refresh]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 12000);
    return () => clearTimeout(timer);
  }, [notice]);
  const change = useCallback(
    async (
      id: string,
      value: ItemChange,
      message = "저장했어요.",
      expected?: Item,
    ) => {
      if (pending.current.has(id)) return null;
      pending.current.add(id);
      setError("");
      try {
        const result = await changeItem(supabase, userId, id, value, expected);
        // Invalidate in-flight reads before updating visible rows.
        generation.current++;
        setItems((current) =>
          current
            .map((it) => (it.id === id ? result.after : it))
            .filter((it) => !it.is_archived),
        );
        setNotice({ message, ...result });
        return result.after;
      } catch (e) {
        setError(e instanceof Error ? e.message : "저장하지 못했어요.");
        return null;
      } finally {
        pending.current.delete(id);
      }
    },
    [userId],
  );
  async function undo() {
    if (!notice || undoing || pending.current.has(notice.after.id)) return;
    setUndoing(true);
    pending.current.add(notice.after.id);
    try {
      await changeItem(
        supabase,
        userId,
        notice.after.id,
        undoChange(notice.before, notice.after),
        notice.after,
      );
      setNotice(null);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "되돌리지 못했어요.");
    } finally {
      pending.current.delete(notice.after.id);
      setUndoing(false);
    }
  }
  return (
    <Context.Provider
      value={{
        items,
        loaded,
        userId,
        projects,
        openItem,
        refresh,
        change,
        reportError: setError,
      }}
    >
      {loadError && (
        <div
          role="alert"
          className="mx-auto max-w-3xl rounded bg-red-50 p-3 text-sm text-danger"
        >
          {loadError}{" "}
          <button className="ml-2 underline" onClick={() => void refresh()}>
            다시 불러오기
          </button>
        </div>
      )}
      {children}
      {selected && (
        <ItemDetail
          key={selected}
          id={selected}
          draft={drafts[selected]}
          onDraft={(draft) =>
            setDrafts((prev) => ({ ...prev, [selected]: draft ?? undefined }))
          }
          memoDraft={memoDrafts[selected] ?? ""}
          onMemoDraft={(value) =>
            setMemoDrafts((prev) => ({ ...prev, [selected]: value }))
          }
          onClose={() => setSelected(null)}
        />
      )}
      {(error || notice) && (
        <div className="fixed inset-x-3 bottom-20 z-[80] mx-auto flex max-w-lg items-center justify-between gap-3 rounded-card border border-ink-200 bg-ink-0 p-3 shadow-lg lg:bottom-5">
          <p
            role={error ? "alert" : "status"}
            className={`text-sm ${error ? "text-danger" : "text-ink-700"}`}
          >
            {error || notice?.message}
          </p>
          {!error && notice && (
            <button
              disabled={undoing}
              onClick={() => void undo()}
              className="min-h-11 shrink-0 px-2 text-sm text-signal-600 disabled:opacity-50"
            >
              {undoing ? "되돌리는 중…" : "되돌리기"}
            </button>
          )}
          <button
            aria-label="알림 닫기"
            className="min-h-11 shrink-0 px-2 text-sm"
            onClick={() => {
              setError("");
              setNotice(null);
            }}
          >
            닫기
          </button>
        </div>
      )}
    </Context.Provider>
  );
}
