"use client";

import { createAuthClient } from "better-auth/react";
import { Activity, BellRing, ChartSpline, Ellipsis, Flame, Globe, History, KeyRound, LayoutDashboard, LogOut, RadioTower, Search, Users, Wrench } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { switchWorkspaceAction } from "@/app/app/actions";
import { CommandPalette, type Command } from "@/components/app/command-palette";
import { Crest, Logo } from "@/components/brand/logo";
import { Dialog } from "@/components/ui/dialog";
import { cn } from "@/lib/cn";

const authClient = createAuthClient();

const NAV = [
  { href: "/app", label: "Overview", icon: LayoutDashboard },
  { href: "/app/monitors", label: "Monitors", icon: Activity },
  { href: "/app/incidents", label: "Incidents", icon: Flame },
  { href: "/app/analytics", label: "Analytics", icon: ChartSpline },
  { href: "/app/scouts", label: "Scouts", icon: RadioTower },
  { href: "/app/notifications", label: "Notifications", icon: BellRing },
  { href: "/app/status-pages", label: "Status pages", icon: Globe },
  { href: "/app/maintenance", label: "Maintenance", icon: Wrench },
  { href: "/app/team", label: "Team", icon: Users },
  { href: "/app/api-keys", label: "API", icon: KeyRound },
  { href: "/app/activity", label: "Activity", icon: History },
];

const PRIMARY = NAV.slice(0, 4);

const isActive = (path: string, href: string) => (href === "/app" ? path === href : path.startsWith(href));

function Badge({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <span className="tabular ml-auto grid h-5 min-w-5 place-items-center rounded-full bg-shu px-1.5 text-xs font-semibold text-sumi">
      {count}
      <span className="sr-only"> active</span>
    </span>
  );
}

function NavList({ activeIncidents, onNavigate, id }: { activeIncidents: number; onNavigate?: () => void; id: string }) {
  const path = usePathname();
  return (
    <ul className="space-y-0.5">
      {NAV.map(({ href, label, icon: Icon }) => {
        const active = isActive(path, href);
        return (
          <li key={href}>
            <Link
              href={href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={cn(
                "relative flex h-10 items-center gap-3 rounded-control px-3 text-sm transition-colors",
                active ? "text-washi" : "text-mist hover:bg-night-2 hover:text-washi",
              )}
            >
              {active && (
                <motion.span layoutId={id} className="absolute inset-0 rounded-control border border-line-strong bg-night-2">
                  <span className="absolute top-2.5 bottom-2.5 -left-px w-0.5 rounded-full bg-kin" />
                </motion.span>
              )}
              <Icon className="relative size-4" aria-hidden />
              <span className="relative">{label}</span>
              {href === "/app/incidents" && (
                <span className="relative ml-auto">
                  <Badge count={activeIncidents} />
                </span>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

type Workspaces = { current: string; all: { id: string; name: string }[] };

/** Only shown to people who belong to more than one workspace. */
function WorkspaceSwitcher({ workspaces }: { workspaces: Workspaces }) {
  const router = useRouter();
  if (workspaces.all.length < 2) return null;
  return (
    <label className="mb-3 block px-1">
      <span className="mb-1 block text-xs text-stone">Workspace</span>
      <select
        value={workspaces.current}
        onChange={async (e) => {
          await switchWorkspaceAction(e.target.value);
          router.push("/app");
          router.refresh();
        }}
        className="h-9 w-full rounded-control border border-line bg-sumi px-2 text-sm"
      >
        {workspaces.all.map((w) => (
          <option key={w.id} value={w.id}>
            {w.name}
          </option>
        ))}
      </select>
    </label>
  );
}

function Account({ name, workspace }: { name: string; workspace: string }) {
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);
  return (
    <div className="flex items-center gap-3 border-t border-line pt-4">
      <span className="grid size-9 shrink-0 place-items-center rounded-full border border-line-strong font-display text-sm">
        {name.slice(0, 1).toUpperCase()}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{name}</span>
        <span className="block truncate text-xs text-stone">{workspace}</span>
      </span>
      <button
        type="button"
        disabled={leaving}
        aria-label="Sign out"
        title="Sign out"
        onClick={async () => {
          setLeaving(true);
          await authClient.signOut();
          router.push("/");
          router.refresh();
        }}
        className="grid size-9 place-items-center rounded-control text-stone transition-colors hover:bg-night-2 hover:text-washi disabled:opacity-50"
      >
        <LogOut className="size-4" />
      </button>
    </div>
  );
}

export function AppShell({
  user,
  workspace,
  isDemo,
  activeIncidents,
  workspaces,
  monitors,
  canWrite,
  children,
}: {
  user: string;
  workspace: string;
  isDemo: boolean;
  activeIncidents: number;
  workspaces: Workspaces;
  monitors: { id: string; name: string }[];
  canWrite: boolean;
  children: ReactNode;
}) {
  const path = usePathname();
  const [menu, setMenu] = useState(false);
  const [search, setSearch] = useState(false);
  const commands: Command[] = [
    ...NAV.map(({ href, label }) => ({ href, label, hint: "Page" })),
    ...(canWrite
      ? [
          { href: "/app/monitors/new", label: "Add a monitor", hint: "Action" },
          { href: "/app/monitors/heartbeat", label: "Add a heartbeat", hint: "Action" },
        ]
      : []),
    ...monitors.map((m) => ({ href: `/app/monitors/${m.id}`, label: m.name, hint: "Monitor" })),
  ];

  return (
    <div className="min-h-svh lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
      <a
        href="#content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-control focus:bg-washi focus:px-3 focus:py-2 focus:text-sumi"
      >
        Skip to content
      </a>

      <aside className="sticky top-0 hidden h-svh flex-col border-r border-line bg-night/60 px-3 py-5 lg:flex">
        <Link href="/app" className="mb-5 px-2">
          <Logo />
        </Link>
        <button
          type="button"
          onClick={() => setSearch(true)}
          aria-keyshortcuts="Control+K Meta+K"
          className="mb-4 flex h-9 items-center gap-3 rounded-control border border-line px-3 text-sm text-stone transition-colors hover:text-washi"
        >
          <Search className="size-4" aria-hidden />
          Jump to
          <kbd className="ml-auto font-sans text-xs">Ctrl K</kbd>
        </button>
        <nav aria-label="Main" className="flex-1 overflow-y-auto">
          <NavList activeIncidents={activeIncidents} id="nav-desktop" />
        </nav>
        <WorkspaceSwitcher workspaces={workspaces} />
        <Account name={user} workspace={workspace} />
      </aside>

      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-sumi/90 px-4 backdrop-blur lg:hidden">
          <Link href="/app" className="flex items-center gap-2">
            <Crest className="size-7" />
            <span className="max-w-[60vw] truncate font-display font-bold">{workspace}</span>
          </Link>
          <button type="button" onClick={() => setSearch(true)} aria-label="Search" className="grid size-10 place-items-center text-stone">
            <Search className="size-5" />
          </button>
        </header>

        {isDemo && (
          <p className="border-b border-kin/30 bg-kin/10 px-4 py-2 text-center text-[13px] text-kin sm:px-8">
            You are exploring the read-only demo. Checks and incidents are real; the payments drill fails on purpose.{" "}
            <Link href="/sign-up" className="underline underline-offset-4">
              Create your own workspace
            </Link>
          </p>
        )}

        <main id="content" className="mx-auto w-full max-w-6xl px-4 py-6 pb-28 sm:px-8 sm:py-10 lg:pb-16">
          {children}
        </main>
      </div>

      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-night/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
      >
        {PRIMARY.map(({ href, label, icon: Icon }) => {
          const active = isActive(path, href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn("relative flex flex-col items-center gap-1 py-2.5 text-[11px]", active ? "text-washi" : "text-stone")}
            >
              {active && <motion.span layoutId="nav-mobile" className="absolute top-0 h-0.5 w-8 rounded-full bg-kin" />}
              <Icon className="size-5" aria-hidden />
              {label}
              {href === "/app/incidents" && activeIncidents > 0 && (
                <span className="absolute top-2 right-[28%] size-2 rounded-full bg-shu" />
              )}
            </Link>
          );
        })}
        <button type="button" onClick={() => setMenu(true)} className="flex flex-col items-center gap-1 py-2.5 text-[11px] text-stone">
          <Ellipsis className="size-5" aria-hidden />
          More
        </button>
      </nav>

      <CommandPalette open={search} onOpenChange={setSearch} commands={commands} />

      <Dialog open={menu} onOpenChange={setMenu} title="Menu" side>
        <nav aria-label="All sections" className="flex-1">
          <NavList activeIncidents={activeIncidents} id="nav-drawer" onNavigate={() => setMenu(false)} />
        </nav>
        <WorkspaceSwitcher workspaces={workspaces} />
        <Account name={user} workspace={workspace} />
      </Dialog>
    </div>
  );
}
