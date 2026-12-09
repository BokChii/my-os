"use client";
import { createContext, useContext, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Project } from "@/types/db";
import { ItemWorkspace } from "./item-workspace";
import { CommandPalette } from "./command-palette";

type Ctx = { active: string | null; userId: string; projects: Project[] };
const ProjectCtx = createContext<Ctx>({
  active: null,
  userId: "",
  projects: [],
});
export const useProject = () => useContext(ProjectCtx);

function Pill({
  on,
  children,
  onClick,
}: {
  on: boolean;
  children: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={
        "min-h-11 shrink-0 rounded-full px-3 py-1 text-[13px] transition " +
        (on
          ? "bg-signal-50 font-medium text-signal-800"
          : "border-[0.5px] border-ink-200 text-ink-500 hover:border-ink-300")
      }
    >
      {children}
    </button>
  );
}

const NAV = [
  { href: "/", label: "today" },
  { href: "/inbox", label: "inbox" },
  { href: "/links", label: "links" },
  { href: "/projects", label: "projects" },
  { href: "/review", label: "review" },
  { href: "/calendar", label: "calendar" },
  { href: "/templates", label: "templates" },
];

export function AppShell({
  userId,
  projects,
  children,
}: {
  userId: string;
  projects: Project[];
  children: React.ReactNode;
}) {
  const [active, setActive] = useState<string | null>(null);
  const [captureOpen, setCaptureOpen] = useState(false);
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCaptureOpen(true);
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  // 프로젝트 스위처는 필터링이 실제로 작동하는 화면에서만 (화이트리스트)
  const showSwitcher = ["/", "/inbox", "/links"].includes(pathname);

  const today = new Date()
    .toLocaleDateString("en-US", {
      month: "numeric",
      day: "numeric",
      weekday: "short",
    })
    .toUpperCase();

  return (
    <ItemWorkspace userId={userId} projects={projects}>
      <ProjectCtx.Provider value={{ active, userId, projects }}>
        <div className="mx-auto max-w-4xl pb-24 lg:pb-6">
          <div className="flex items-center justify-between border-b-[0.5px] border-ink-200 px-5 py-3.5">
            <div className="flex items-center gap-4">
              <Link
                href="/"
                className="font-mono text-[17px] font-medium tracking-tight text-signal-400 transition hover:text-signal-600"
              >
                KDS_OS
              </Link>
              <nav
                aria-label="주 메뉴"
                className="hidden gap-3 font-mono text-[13px] lg:flex"
              >
                {NAV.map((n) => (
                  <Link
                    key={n.href}
                    href={n.href}
                    className={
                      "transition " +
                      (pathname === n.href
                        ? "font-medium text-signal-600"
                        : "text-ink-400 hover:text-ink-700")
                    }
                  >
                    {n.label}
                  </Link>
                ))}
              </nav>
            </div>
            <div className="flex items-center gap-3">
              <button
                onClick={() => setCaptureOpen(true)}
                aria-label="검색 또는 할 일 추가"
                className="min-h-11 rounded border-[0.5px] border-ink-200 px-3 py-1 font-mono text-[12px] text-ink-400 hover:border-ink-300 hover:text-ink-500"
              >
                + 추가 / 검색
              </button>
              <span className="hidden font-mono text-[13px] text-ink-400 md:inline">
                {today}
              </span>
            </div>
          </div>

          {showSwitcher && (
            <div className="flex items-center gap-2 overflow-x-auto whitespace-nowrap px-4 py-2.5 lg:flex-wrap">
              <Pill on={active === null} onClick={() => setActive(null)}>
                전체
              </Pill>
              {projects.map((p) => (
                <Pill
                  key={p.id}
                  on={active === p.id}
                  onClick={() => setActive(p.id)}
                >
                  {p.name}
                </Pill>
              ))}
            </div>
          )}

          <main className="px-3 py-3 sm:px-5">{children}</main>
        </div>
        <nav
          aria-label="모바일 메뉴"
          className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-ink-200 bg-ink-0 px-2 pb-[env(safe-area-inset-bottom)] lg:hidden"
        >
          {[NAV[0], NAV[1], NAV[5]].map((n) => (
            <Link
              key={n.href}
              href={n.href}
              aria-current={pathname === n.href ? "page" : undefined}
              onClick={() => setMoreOpen(false)}
              className={`flex min-h-14 items-center justify-center text-sm ${pathname === n.href ? "font-medium text-signal-600" : "text-ink-500"}`}
            >
              {n.label}
            </Link>
          ))}
          <button
            aria-expanded={moreOpen}
            aria-controls="mobile-more"
            onClick={() => setMoreOpen((v) => !v)}
            className="min-h-14 text-sm text-ink-500"
          >
            더보기
          </button>
          {moreOpen && (
            <div
              id="mobile-more"
              className="absolute inset-x-2 bottom-full mb-2 grid grid-cols-2 gap-1 rounded-panel border border-ink-200 bg-ink-0 p-2 shadow-lg"
            >
              {NAV.filter(
                (n) => !["/", "/inbox", "/calendar"].includes(n.href),
              ).map((n) => (
                <Link
                  key={n.href}
                  href={n.href}
                  onClick={() => setMoreOpen(false)}
                  className={`flex min-h-12 items-center justify-center rounded text-sm ${pathname === n.href ? "bg-signal-50 text-signal-800" : "text-ink-700"}`}
                >
                  {n.label}
                </Link>
              ))}
            </div>
          )}
        </nav>
        {captureOpen && (
          <CommandPalette
            open={captureOpen}
            onOpenChange={setCaptureOpen}
            userId={userId}
            projects={projects}
            activeProject={active}
          />
        )}
      </ProjectCtx.Provider>
    </ItemWorkspace>
  );
}
