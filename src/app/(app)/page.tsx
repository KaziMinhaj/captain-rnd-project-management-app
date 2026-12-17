import Link from "next/link";
import { requireUser } from "@/server/session";
import { listProjects, myTasks, type ProjectSummary } from "@/server/queries";
import { ProjectRow } from "@/components/project-row";
import { fmtDate } from "@/components/ui";

function Stat({ label, value, tone, href }: { label: string; value: number; tone?: string; href: string }) {
  return (
    <Link href={href} className="card block px-4 py-3 hover:border-accent">
      <p className={`text-3xl font-semibold ${tone ?? ""}`}>{value}</p>
      <p className="text-xs uppercase tracking-wide text-muted">{label}</p>
    </Link>
  );
}

function Section({ title, empty, items }: { title: string; empty: string; items: ProjectSummary[] }) {
  return (
    <section className="mt-8">
      <h2 className="mb-2 text-lg font-semibold">{title}</h2>
      <div className="card divide-y divide-line overflow-hidden">
        {items.length === 0 ? <p className="px-4 py-3 text-sm text-muted">{empty}</p> : items.slice(0, 8).map((p) => <ProjectRow key={p.id} p={p} />)}
      </div>
    </section>
  );
}

export default async function Dashboard() {
  const u = await requireUser();
  const all = await listProjects(u);

  if (u.role === "production_manager") {
    const waiting = all.filter((p) => p.status === "awaiting_acceptance");
    return (
      <>
        <h1 className="text-3xl font-semibold">Handovers</h1>
        <p className="mt-1 text-sm text-muted">Final outputs from R&amp;D waiting for your acceptance.</p>
        <Section title="Awaiting your acceptance" empty="Nothing is waiting for you." items={waiting} />
        <Section title="Recently completed" empty="No completed projects yet." items={all.filter((p) => p.status === "completed").slice(0, 8)} />
      </>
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
    <>
      <h1 className="text-3xl font-semibold">Hello, {u.name.split(" ")[0]}</h1>
      <p className="mt-1 text-sm text-muted">
        {today.length ? `You have ${today.length} stage${today.length > 1 ? "s" : ""} to act on.` : "Nothing is waiting on you right now."}
      </p>

      <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Active projects" value={active.length} href="/projects" />
        <Stat label="Overdue" value={overdue.length} tone="text-red-700" href="/projects?risk=overdue" />
        <Stat label="At risk" value={atRisk.length} tone="text-amber-700" href="/projects?risk=at_risk" />
        <Stat label="Stuck" value={stuck.length} tone="text-red-700" href="/projects?stuck=1" />
        <Stat label="Awaiting acceptance" value={awaiting.length} tone="text-violet-700" href="/projects?status=awaiting_acceptance" />
      </div>

      {today.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-2 text-lg font-semibold">Your next actions</h2>
          <div className="card divide-y divide-line overflow-hidden">
            {today.slice(0, 5).map((t) => (
              <Link key={t.s.id} href={`/projects/${t.s.projectId}`} className="flex items-center justify-between px-4 py-3 text-sm hover:bg-stone-50">
                <span>
                  <span className="font-medium">{t.s.name}</span> <span className="text-muted">· {t.title}</span>
                </span>
                <span className={t.overdue ? "font-medium text-red-700" : "text-muted"}>{fmtDate(t.s.deadline)}</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      <Section title="Overdue" empty="No overdue projects." items={overdue} />
      <Section title="At risk" empty="No projects at risk." items={atRisk} />
      <Section title="Stuck with someone for too long" empty="Nothing is stuck." items={stuck} />
    </>
  );
}
