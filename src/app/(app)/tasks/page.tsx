import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/server/session";
import { myTasks } from "@/server/queries";
import { StatusPill, fmtDate } from "@/components/ui";

type Task = Awaited<ReturnType<typeof myTasks>>[number];

function TaskList({ items, empty }: { items: Task[]; empty: string }) {
  return (
    <div className="card divide-y divide-line overflow-hidden">
      {items.length === 0 && <p className="px-4 py-3 text-sm text-muted">{empty}</p>}
      {items.map((t) => (
        <Link key={t.s.id} href={`/projects/${t.s.projectId}#stage-${t.s.id}`} className="flex flex-wrap items-center gap-x-3 px-4 py-3 text-sm hover:bg-stone-50">
          <span className="font-medium">{t.s.name}</span>
          <StatusPill status={t.s.status} />
          <span className="text-muted">{t.title}</span>
          <span className={`ml-auto ${t.overdue ? "font-medium text-red-700" : "text-muted"}`}>{t.overdue ? "Overdue · " : "Due "}{fmtDate(t.s.deadline)}</span>
        </Link>
      ))}
    </div>
  );
}

export default async function Tasks() {
  const u = await requireUser();
  if (u.role === "production_manager") redirect("/");
  const tasks = await myTasks(u);

  return (
    <>
      <h1 className="text-3xl font-semibold">My tasks</h1>
      <h2 className="mb-2 mt-6 text-lg font-semibold">Ready for you</h2>
      <TaskList items={tasks.filter((t) => t.actionable)} empty="Nothing for you to act on right now." />
      <h2 className="mb-2 mt-8 text-lg font-semibold">Coming up (waiting on earlier stages)</h2>
      <TaskList items={tasks.filter((t) => !t.actionable)} empty="No upcoming stages assigned to you." />
    </>
  );
}
