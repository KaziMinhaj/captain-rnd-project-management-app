import Link from "next/link";
import { requireUser } from "@/server/session";
import { listProjects, myTasks, type ProjectSummary } from "@/server/queries";
import { ProjectRow } from "@/components/project-row";
import { PageHeader, fmtDate } from "@/components/status";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

function Stat({ label, value, tone, href }: { label: string; value: number; tone?: string; href: string }) {
  return (
    <Link href={href} className="block transition-opacity hover:opacity-80">
      <Card size="sm">
        <CardHeader>
          <CardDescription>{label}</CardDescription>
          <div className={`text-3xl font-semibold leading-none tabular-nums ${tone ?? ""}`}>{value}</div>
        </CardHeader>
      </Card>
    </Link>
  );
}

function ProjectList({ title, empty, items }: { title: string; empty: string; items: ProjectSummary[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent className="px-0">
        <div className="divide-y border-y">
          {items.length === 0 ? <p className="px-4 py-4 text-sm text-muted-foreground">{empty}</p> : items.slice(0, 8).map((p) => <ProjectRow key={p.id} p={p} />)}
        </div>
      </CardContent>
    </Card>
  );
}

export default async function Dashboard() {
  const u = await requireUser();
  const all = await listProjects(u);

  if (u.role === "production_manager") {
    return (
      <div className="space-y-6">
        <PageHeader title="Handovers" description="Final outputs from R&D waiting for your acceptance." />
        <ProjectList title="Awaiting your acceptance" empty="Nothing is waiting for you." items={all.filter((p) => p.status === "awaiting_acceptance")} />
        <ProjectList title="Recently completed" empty="No completed projects yet." items={all.filter((p) => p.status === "completed")} />
      </div>
    );
  }

  const active = all.filter((p) => p.status === "active");
  const overdue = active.filter((p) => p.risk === "overdue");
  const atRisk = active.filter((p) => p.risk === "at_risk");
  const stuck = active.filter((p) => p.activeStages.some((s) => s.stuck));
  const awaiting = all.filter((p) => p.status === "awaiting_acceptance");
  const tasks = await myTasks(u);
  const today = tasks.filter((t) => t.actionable);

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Hello, ${u.name.split(" ")[0]}`}
        description={today.length ? `You have ${today.length} stage${today.length > 1 ? "s" : ""} to act on.` : "Nothing is waiting on you right now."}
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Stat label="Active projects" value={active.length} href="/projects" />
        <Stat label="Overdue" value={overdue.length} tone="text-destructive" href="/projects?risk=overdue" />
        <Stat label="At risk" value={atRisk.length} tone="text-amber-600" href="/projects?risk=at_risk" />
        <Stat label="Stuck" value={stuck.length} tone="text-destructive" href="/projects?stuck=1" />
        <Stat label="Awaiting acceptance" value={awaiting.length} tone="text-violet-600" href="/projects?status=awaiting_acceptance" />
      </div>

      {today.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Your next actions</CardTitle>
          </CardHeader>
          <CardContent className="px-0">
            <div className="divide-y border-y">
              {today.slice(0, 5).map((t) => (
                <Link key={t.s.id} href={`/projects/${t.s.projectId}#stage-${t.s.id}`} className="flex items-center justify-between px-4 py-3 text-sm hover:bg-muted/50">
                  <span>
                    <span className="font-medium">{t.s.name}</span> <span className="text-muted-foreground">· {t.title}</span>
                  </span>
                  <span className={t.overdue ? "font-medium text-destructive" : "text-muted-foreground"}>{fmtDate(t.s.deadline)}</span>
                </Link>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      <ProjectList title="Overdue" empty="No overdue projects." items={overdue} />
      <ProjectList title="At risk" empty="No projects at risk." items={atRisk} />
      <ProjectList title="Stuck with someone for too long" empty="Nothing is stuck." items={stuck} />
    </div>
  );
}
