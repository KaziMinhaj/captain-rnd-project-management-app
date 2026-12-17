import Link from "next/link";
import { requireUser } from "@/server/session";
import { unreadCount } from "@/server/queries";
import { ROLE_LABELS, canCreateProject, canManageSettings } from "@/lib/permissions";
import { SignOutButton } from "@/components/sign-out";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const u = await requireUser();
  const unread = await unreadCount(u.id);
  const nav: [string, string][] = [["/", "Dashboard"]];
  if (u.role !== "production_manager") nav.push(["/tasks", "My tasks"]);
  nav.push(["/projects", u.role === "production_manager" ? "Handovers" : "Projects"]);
  if (canCreateProject(u)) nav.push(["/projects/new", "New project"]);
  nav.push(["/notifications", unread ? `Notifications (${unread})` : "Notifications"]);
  if (canManageSettings(u)) nav.push(["/admin/users", "Users"], ["/admin/sections", "Sections"], ["/admin/template", "Stages & settings"]);

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <aside className="bg-[#123f3d] text-white md:sticky md:top-0 md:h-screen md:w-60 md:shrink-0">
        <div className="px-5 py-5">
          <p className="text-[11px] font-medium uppercase tracking-widest text-white/60">R&amp;D</p>
          <p className="font-serif text-xl">Project Tracker</p>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-col md:overflow-visible">
          {nav.map(([href, label]) => (
            <Link key={href} href={href} className="whitespace-nowrap rounded-md px-3 py-2 text-sm text-white/85 hover:bg-white/10 hover:text-white">
              {label}
            </Link>
          ))}
        </nav>
        <div className="px-5 py-4 md:absolute md:bottom-0 md:left-0 md:right-0">
          <p className="truncate text-sm">{u.name}</p>
          <p className="text-xs text-white/60">{ROLE_LABELS[u.role]}</p>
          <SignOutButton />
        </div>
      </aside>
      <main className="min-w-0 flex-1 px-5 py-6 md:px-10 md:py-8">{children}</main>
    </div>
  );
}
