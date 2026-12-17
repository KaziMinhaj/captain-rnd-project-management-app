"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bell,
  BookOpenCheck,
  ChevronsUpDown,
  FolderKanban,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Network,
  PlusCircle,
  Settings2,
  Users,
  Layers,
} from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "@/components/ui/sidebar";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { authClient } from "@/lib/auth-client";
import { useOpenNewProject } from "@/components/new-project-dialog";

const icons = { dashboard: LayoutDashboard, tasks: ListChecks, projects: FolderKanban, handovers: BookOpenCheck, new: PlusCircle, bell: Bell, users: Users, sections: Network, stages: Settings2 } as const;
export type NavIcon = keyof typeof icons;
export interface NavItem {
  href: string;
  label: string;
  icon: NavIcon;
  badge?: number;
  /** Opens the New project dialog instead of going to a page. */
  newProject?: boolean;
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

export function AppSidebar({ main, admin, user }: { main: NavItem[]; admin: NavItem[]; user: { name: string; email: string; roleLabel: string } }) {
  const path = usePathname();
  const openNewProject = useOpenNewProject();
  const active = (href: string) => (href === "/" ? path === "/" : path === href || (path.startsWith(`${href}/`)));

  const group = (label: string | null, items: NavItem[]) => (
    <SidebarGroup>
      {label && <SidebarGroupLabel>{label}</SidebarGroupLabel>}
      <SidebarMenu>
        {items.map((it) => {
          const Icon = icons[it.icon];
          if (it.newProject)
            return (
              <SidebarMenuItem key={it.href}>
                <SidebarMenuButton onClick={() => openNewProject?.()}>
                  <Icon />
                  <span>{it.label}</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            );
          return (
            <SidebarMenuItem key={it.href}>
              <SidebarMenuButton isActive={active(it.href)} render={<Link href={it.href} />}>
                <Icon />
                <span>{it.label}</span>
              </SidebarMenuButton>
              {it.badge ? <SidebarMenuBadge>{it.badge}</SidebarMenuBadge> : null}
            </SidebarMenuItem>
          );
        })}
      </SidebarMenu>
    </SidebarGroup>
  );

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" render={<Link href="/" />}>
              <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                <Layers className="size-4" />
              </div>
              <div className="grid flex-1 text-left text-sm leading-tight">
                <span className="truncate font-semibold">R&amp;D Tracker</span>
                <span className="truncate text-xs text-muted-foreground">Project management</span>
              </div>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        {group("Workspace", main)}
        {admin.length > 0 && group("Administration", admin)}
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger render={<SidebarMenuButton size="lg" />}>
                <Avatar className="size-8 rounded-lg">
                  <AvatarFallback className="rounded-lg">{initials(user.name)}</AvatarFallback>
                </Avatar>
                <div className="grid flex-1 text-left text-sm leading-tight">
                  <span className="truncate font-medium">{user.name}</span>
                  <span className="truncate text-xs text-muted-foreground">{user.roleLabel}</span>
                </div>
                <ChevronsUpDown className="ml-auto size-4" />
              </DropdownMenuTrigger>
              <DropdownMenuContent side="top" align="start" className="min-w-56">
                <DropdownMenuLabel className="font-normal">
                  <p className="text-sm font-medium text-foreground">{user.name}</p>
                  <p className="text-xs text-muted-foreground">{user.email}</p>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={async () => {
                    await authClient.signOut();
                    window.location.href = "/login";
                  }}
                >
                  <LogOut /> Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
