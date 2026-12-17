import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/server/session";
import { myTasks } from "@/server/queries";
import { PageHeader, StatusPill, fmtDate } from "@/components/status";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

type Task = Awaited<ReturnType<typeof myTasks>>[number];

function TaskList({ title, description, items, empty }: { title: string; description: string; items: Task[]; empty: string }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="px-0">
        <div className="divide-y border-y">
          {items.length === 0 && <p className="px-4 py-4 text-sm text-muted-foreground">{empty}</p>}
          {items.map((t) => (
            <Link key={t.s.id} href={`/projects/${t.s.projectId}#stage-${t.s.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm transition-colors hover:bg-muted/50">
              <span className="font-medium">{t.s.name}</span>
              <StatusPill status={t.s.status} />
              <span className="text-muted-foreground">{t.title}</span>
              <span className={`ml-auto ${t.overdue ? "font-medium text-destructive" : "text-muted-foreground"}`}>
                {t.overdue ? "Overdue · " : "Due "}
                {fmtDate(t.s.deadline)}
              </span>
            </Link>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

export default async function Tasks() {
  const u = await requireUser();
  if (u.role === "production_manager") redirect("/");
  const tasks = await myTasks(u);

  return (
    <div className="space-y-6">
      <PageHeader title="My tasks" description="Stages assigned to you, soonest deadline first." />
      <TaskList title="Ready for you" description="You can start or continue these now." items={tasks.filter((t) => t.actionable)} empty="Nothing for you to act on right now." />
      <TaskList title="Coming up" description="Waiting on earlier stages to finish." items={tasks.filter((t) => !t.actionable)} empty="No upcoming stages assigned to you." />
    </div>
  );
}
