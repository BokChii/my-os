"use client";

import { useEffect, useRef, useState } from "react";
import type { Item } from "@/types/db";
import { supabase } from "@/lib/supabase/client";
import {
  loadItem,
  isWaiting,
  type ItemFields,
  type WorkflowFields,
} from "@/lib/item-workflow";
import { localDate } from "@/lib/dates";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "./ui/dialog";
import { ItemMemoPanel } from "./item-memos";
import { useItems } from "./item-workspace";

export type DetailDraft = {
  title: string;
  project: string;
  focus: string;
  due: string;
  state: string;
  followUp: string;
  nextAction: string;
  start: string;
  end: string;
  base: Item;
};
function dateTime(value: string | null) {
  if (!value) return "";
  const d = new Date(value);
  return `${localDate(d)}T${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}
function values(item: Item): DetailDraft {
  return {
    title: item.title,
    project: item.project_id ?? "",
    focus: item.focus_date ?? "",
    due: item.due_date ?? "",
    state:
      item.status === "done" ? "done" : isWaiting(item) ? "waiting" : "active",
    followUp: item.metadata?.follow_up_date ?? "",
    nextAction: item.metadata?.next_action ?? "",
    start: dateTime(item.start_at),
    end: dateTime(item.end_at),
    base: item,
  };
}
const inputClass =
  "min-h-11 w-full min-w-0 rounded-card border border-ink-200 bg-ink-0 px-3 py-2 text-sm text-ink-900 outline-none focus:border-signal-400";

export function ItemDetail({
  id,
  draft,
  onDraft,
  memoDraft,
  onMemoDraft,
  onClose,
}: {
  id: string;
  draft?: DetailDraft;
  onDraft: (draft: DetailDraft | null) => void;
  memoDraft: string;
  onMemoDraft: (value: string) => void;
  onClose: () => void;
}) {
  const { userId, projects, change, refresh } = useItems();
  const [item, setItem] = useState<Item | null>(null);
  const [form, setForm] = useState<DetailDraft | null>(draft ?? null);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [saving, setSaving] = useState(false);
  const [memoSaving, setMemoSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const busy = useRef(false);
  const initialDraft = useRef(draft);
  useEffect(() => {
    let cancelled = false;
    loadItem(supabase, userId, id)
      .then((data) => {
        if (cancelled) return;
        if (data.is_archived) {
          setError("보관된 항목이에요. 닫고 목록을 새로고침해주세요.");
          return;
        }
        setItem(data);
        setForm(initialDraft.current ?? values(data));
        setError("");
      })
      .catch((e: unknown) => {
        if (!cancelled)
          setError(e instanceof Error ? e.message : "불러오지 못했어요.");
      });
    return () => {
      cancelled = true;
    };
  }, [id, userId, reload]);
  function edit(key: keyof Omit<DetailDraft, "base">, value: string) {
    if (!form) return;
    const next = { ...form, [key]: value };
    setForm(next);
    onDraft(next);
    setSaved(false);
  }
  async function save() {
    if (!form || !item || busy.current) return;
    busy.current = true;
    setSaving(true);
    setError("");
    const original = values(form.base);
    const fields: ItemFields = {};
    const workflow: WorkflowFields = {};
    if (form.title !== original.title) fields.title = form.title;
    if (form.project !== original.project)
      fields.project_id = form.project || null;
    if (form.focus !== original.focus) fields.focus_date = form.focus || null;
    if (form.due !== original.due) fields.due_date = form.due || null;
    if (form.start !== original.start)
      fields.start_at = form.start ? new Date(form.start).toISOString() : null;
    if (form.end !== original.end)
      fields.end_at = form.end ? new Date(form.end).toISOString() : null;
    if (form.state === "done" && form.followUp !== original.followUp)
      workflow.follow_up_date = null;
    if (form.state !== original.state) {
      fields.status = form.state === "done" ? "done" : "active";
      workflow.waiting = form.state === "waiting";
    }
    if (form.followUp !== original.followUp && form.state !== "done")
      workflow.follow_up_date = form.followUp || null;
    if (form.nextAction !== original.nextAction)
      workflow.next_action = form.nextAction.trim() || null;
    if (
      form.base.status === "inbox" &&
      form.state !== "done" &&
      (form.focus || form.due || form.followUp || form.state === "waiting")
    )
      fields.status = "active";
    const result = await change(
      id,
      { fields, workflow },
      "항목을 저장했어요.",
      form.base,
    );
    if (result) {
      setItem(result);
      setForm(values(result));
      onDraft(null);
      setSaved(true);
    } else
      setError(
        "저장하지 못했어요. 입력 내용은 유지됩니다. 아래 알림을 확인해주세요.",
      );
    busy.current = false;
    setSaving(false);
  }
  const close = () => {
    if (!busy.current && !memoSaving) onClose();
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="max-h-[92dvh] gap-4 overflow-y-auto rounded-panel border-ink-200 bg-ink-0 p-5 sm:max-w-xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="mb-1 font-mono text-xs text-signal-600">
              ITEM DETAILS
            </p>
            <DialogTitle className="break-words text-lg">
              {item?.title ?? "항목 상세"}
            </DialogTitle>
          </div>
          <button
            disabled={saving || memoSaving}
            onClick={close}
            className="min-h-11 shrink-0 px-3 text-sm"
          >
            닫기
          </button>
        </div>
        <DialogDescription className="text-xs leading-relaxed text-ink-500">
          실행 예정일은 내가 할 날짜, 마감일은 끝내야 하는 날짜예요. 메모와 다음
          행동을 함께 관리하세요.
        </DialogDescription>
        {error && (
          <div role="alert" className="text-sm text-danger">
            {error}
            {!item && (
              <button
                className="ml-2 underline"
                onClick={() => setReload((n) => n + 1)}
              >
                다시 불러오기
              </button>
            )}
          </div>
        )}
        {!item && !error && <p role="status">불러오는 중…</p>}
        {item && form && (
          <>
            <details className="rounded-card border border-ink-200 p-3">
              <summary className="cursor-pointer text-sm font-medium text-ink-700">
                일정·대기 설정{" "}
                <span className="ml-2 text-xs font-normal text-ink-500">
                  {form.state === "waiting"
                    ? "대기 중"
                    : form.state === "done"
                      ? "완료"
                      : "할 일"}
                  {form.followUp
                    ? ` · ${form.followUp} 확인`
                    : form.focus
                      ? ` · ${form.focus} 실행`
                      : ""}
                </span>
              </summary>
              <button
                disabled={saving || memoSaving}
                className="my-3 self-start text-xs text-ink-500 underline"
                onClick={() => {
                  onDraft(null);
                  initialDraft.current = undefined;
                  setForm(values(item));
                  setReload((n) => n + 1);
                }}
              >
                작성 취소 · 최신 내용 다시 불러오기
              </button>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void save();
                }}
              >
                <fieldset
                  disabled={saving || memoSaving}
                  className="flex min-w-0 flex-col gap-3 disabled:opacity-60"
                >
                  <label className="text-xs text-ink-500">
                    제목
                    <input
                      required
                      maxLength={500}
                      value={form.title}
                      onChange={(e) => edit("title", e.target.value)}
                      className={inputClass}
                    />
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="min-w-0 text-xs text-ink-500">
                      프로젝트
                      <select
                        value={form.project}
                        onChange={(e) => edit("project", e.target.value)}
                        className={inputClass}
                      >
                        <option value="">프로젝트 없음</option>
                        {form.project &&
                          !projects.some((p) => p.id === form.project) && (
                            <option value={form.project}>
                              보관된 프로젝트
                            </option>
                          )}
                        {projects.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="min-w-0 text-xs text-ink-500">
                      상태
                      <select
                        value={form.state}
                        onChange={(e) => edit("state", e.target.value)}
                        className={inputClass}
                      >
                        <option value="active">할 일</option>
                        <option value="waiting">대기</option>
                        <option value="done">완료</option>
                      </select>
                    </label>
                    <label className="min-w-0 text-xs text-ink-500">
                      실행 예정일
                      <input
                        type="date"
                        value={form.focus}
                        onChange={(e) => edit("focus", e.target.value)}
                        className={inputClass}
                      />
                    </label>
                    <label className="min-w-0 text-xs text-ink-500">
                      마감일
                      <input
                        type="date"
                        value={form.due}
                        onChange={(e) => edit("due", e.target.value)}
                        className={inputClass}
                      />
                    </label>
                  </div>
                  <details>
                    <summary className="cursor-pointer py-2 text-xs text-ink-500">
                      시간 설정
                      {form.start
                        ? ` · ${form.start.replace("T", " ")}`
                        : " (선택)"}
                    </summary>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <label className="min-w-0 text-xs text-ink-500">
                        시작 시간
                        <input
                          type="datetime-local"
                          value={form.start}
                          onChange={(e) => edit("start", e.target.value)}
                          className={inputClass}
                        />
                      </label>
                      <label className="min-w-0 text-xs text-ink-500">
                        종료 시간
                        <input
                          type="datetime-local"
                          value={form.end}
                          onChange={(e) => edit("end", e.target.value)}
                          className={inputClass}
                        />
                      </label>
                    </div>
                  </details>
                  <div className="rounded-card bg-signal-50 p-3">
                    <label className="block text-xs text-ink-700">
                      다음 행동
                      <input
                        maxLength={500}
                        placeholder="예: 담당자에게 수정 견적 회신 요청"
                        value={form.nextAction}
                        onChange={(e) => edit("nextAction", e.target.value)}
                        className={`${inputClass} mt-1`}
                      />
                    </label>
                    <label className="mt-3 block text-xs text-ink-700">
                      다시 확인할 날짜
                      <input
                        type="date"
                        disabled={form.state === "done"}
                        value={form.followUp}
                        onChange={(e) => edit("followUp", e.target.value)}
                        className={`${inputClass} mt-1`}
                      />
                    </label>
                    <p className="mt-2 text-xs leading-relaxed text-ink-500">
                      지정한 날부터 TODAY의 ‘다시 확인’에 표시돼요. 확인 날짜를
                      바꾸거나 비우면 목록에서 내려갑니다.
                    </p>
                  </div>
                  <div className="flex items-center justify-between">
                    <span role="status" className="text-xs text-success">
                      {saved
                        ? "저장했어요."
                        : "수정 중인 내용은 창을 닫아도 유지돼요."}
                    </span>
                    <button
                      type="submit"
                      className="min-h-11 rounded bg-signal-400 px-4 text-sm text-white"
                    >
                      {saving ? "저장 중…" : "변경 저장"}
                    </button>
                  </div>
                </fieldset>
              </form>
            </details>
            {item.content && (
              <details>
                <summary className="cursor-pointer py-2 text-xs text-ink-500">
                  본문 보기
                </summary>
                <p className="whitespace-pre-wrap break-words text-sm text-ink-700">
                  {item.content}
                </p>
              </details>
            )}
            {item.url && /^https?:\/\//.test(item.url) && (
              <a
                href={item.url}
                target="_blank"
                rel="noreferrer"
                className="break-all text-sm text-signal-600 underline"
              >
                원문 링크 열기
              </a>
            )}
            <ItemMemoPanel
              item={item}
              userId={userId}
              draft={memoDraft}
              onDraftChange={onMemoDraft}
              onSavingChange={setMemoSaving}
              disabled={saving}
              onSaved={(metadata) => {
                setItem((current) =>
                  current ? { ...current, metadata } : current,
                );
                void refresh();
              }}
            />
            {item.metadata?.schedule_history?.length ? (
              <details className="text-xs text-ink-500">
                <summary className="cursor-pointer py-2">
                  일정 변경 이력 {item.metadata.schedule_history.length}개
                </summary>
                <ul className="space-y-1">
                  {[...item.metadata.schedule_history]
                    .reverse()
                    .map((entry, i) => (
                      <li key={i}>
                        {entry.from ?? "미지정"} → {entry.to ?? "미지정"} ·{" "}
                        {localDate(new Date(entry.at))}
                      </li>
                    ))}
                </ul>
              </details>
            ) : null}
            <button
              disabled={saving || memoSaving}
              onClick={async () => {
                if (busy.current) return;
                busy.current = true;
                setSaving(true);
                const result = await change(
                  id,
                  { fields: { is_archived: true } },
                  "항목을 보관했어요.",
                );
                busy.current = false;
                setSaving(false);
                if (result) {
                  onDraft(null);
                  onClose();
                }
              }}
              className="min-h-11 rounded border border-ink-200 text-sm text-ink-500"
            >
              항목 보관
            </button>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
