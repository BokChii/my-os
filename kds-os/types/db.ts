export type ItemType =
  | "task"
  | "note"
  | "link"
  | "event"
  | "template"
  | "review";
export type ItemStatus = "inbox" | "active" | "done" | "archived";
export type ReadState = "unread" | "reading" | "read";

export interface ItemMemo {
  id: string;
  body: string;
  created_at: string;
}

export interface Project {
  id: string;
  name: string;
  color: string | null;
  status: "active" | "paused" | "done";
  sort_order: number;
  is_archived?: boolean;
}

export interface Item {
  id: string;
  type: ItemType;
  title: string;
  content: string | null;
  status: ItemStatus;
  priority: 0 | 1 | 2 | 3;
  project_id: string | null;
  tags: string[];
  due_date: string | null;
  start_at: string | null;
  end_at: string | null;
  reminder_at: string | null;
  focus_date: string | null;
  focus_rank: number | null;
  routine_id: string | null;
  url: string | null;
  metadata: {
    title?: string;
    description?: string;
    image?: string;
    site_name?: string;
    read_state?: ReadState;
    summary?: string;
    variables?: string[];
    memos?: ItemMemo[];
    waiting?: boolean | null;
    follow_up_date?: string | null;
    next_action?: string | null;
    completed_at?: string | null;
    schedule_history?: { from: string | null; to: string | null; at: string }[];
  };
  is_favorite: boolean;
  is_archived: boolean;
  created_at: string;
  updated_at: string;
}

export type RoutineFreq = "daily" | "weekly" | "biweekly" | "monthly";

export interface Routine {
  id: string;
  title: string;
  freq: RoutineFreq;
  weekdays: number[] | null; // 0=월 … 6=일
  month_day: number | null; // 1~31
  anchor_date: string | null;
  project_id: string | null;
  is_active: boolean;
  created_at: string;
}
