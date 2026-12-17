import { requireUser } from "@/server/session";
import { listFlows, unreadCount } from "@/server/queries";
import { ROLE_LABELS, canCreateProject, canManageSettings } from "@/lib/permissions";
import { NewProjectProvider } from "@/components/new-project-dialog";
import { AppSidebar, type NavItem } from "@/components/app-sidebar";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { Separator } from "@/components/ui/separator";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const u = await requireUser();
  const unread = await unreadCount(u.id);
  const flows = canCreateProject(u) ? (await listFlows()).map((f) => ({ id: f.id, name: f.name, stageCount: f.stageCount, isDefault: f.isDefault })) : [];
  const pm = u.role === "production_manager";

  const main: NavItem[] = [{ href: "/", label: "Dashboard", icon: "dashboard" }];
  if (!pm) main.push({ href: "/tasks", label: "My tasks", icon: "tasks" });
  main.push({ href: "/projects", label: pm ? "Handovers" : "Projects", icon: pm ? "handovers" : "projects" });
  if (canCreateProject(u)) main.push({ href: "#new-project", label: "New project", icon: "new", newProject: true });
  main.push({ href: "/notifications", label: "Notifications", icon: "bell", badge: unread || undefined });

  const admin: NavItem[] = canManageSettings(u)
    ? [
        { href: "/admin/users", label: "Users", icon: "users" },
        { href: "/admin/sections", label: "Sections", icon: "sections" },
        { href: "/admin/flows", label: "Flows & settings", icon: "stages" },
      ]
    : [];

  return (
    <NewProjectProvider flows={flows}>
    <SidebarProvider>
      <AppSidebar main={main} admin={admin} user={{ name: u.name, email: u.email, roleLabel: ROLE_LABELS[u.role] }} />
      <SidebarInset>
        <header className="flex h-14 shrink-0 items-center gap-2 border-b px-4">
          <SidebarTrigger className="-ml-1" />
          <Separator orientation="vertical" className="mr-2 h-4" />
          <span className="text-sm text-muted-foreground">R&amp;D Project Tracker</span>
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 p-4 md:p-8">{children}</main>
      </SidebarInset>
    </SidebarProvider>
    </NewProjectProvider>
  );
}
