import Link from "next/link";
import { requireUser } from "@/server/session";
import { listProjects, listSections } from "@/server/queries";
import { ProjectRow } from "@/components/project-row";

export default async function ProjectsPage({ searchParams }: PageProps<"/projects">) {
  const u = await requireUser();
  const q = await searchParams;
  const one = (k: string) => (typeof q[k] === "string" ? (q[k] as string) : "");
  const [all, sections] = await Promise.all([listProjects(u), listSections()]);

  const status = one("status");
  const risk = one("risk");
  const section = one("section");
  const text = one("q").toLowerCase();
  const stuck = one("stuck") === "1";

  const items = all.filter(
    (p) =>
      (!status || p.status === status) &&
      (!risk || (p.status === "active" && p.risk === risk)) &&
      (!section || String(p.sectionId) === section) &&
      (!stuck || (p.status === "active" && p.activeStages.some((s) => s.stuck))) &&
      (!text || p.title.toLowerCase().includes(text)),
  );

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-3xl font-semibold">{u.role === "production_manager" ? "Handovers" : "Projects"}</h1>
        {(u.role === "admin" || u.role === "rnd_incharge" || u.role === "section_head") && (
          <Link href="/projects/new" className="btn">New project</Link>
        )}
      </div>

      <form className="card mt-5 grid gap-3 p-3 sm:grid-cols-5">
        <input name="q" defaultValue={one("q")} placeholder="Search title" className="input sm:col-span-2" />
        <select name="status" defaultValue={status} className="input">
          <option value="">Any status</option>
          <option value="active">Active</option>
          <option value="awaiting_acceptance">Awaiting acceptance</option>
          <option value="completed">Completed</option>
        </select>
        <select name="risk" defaultValue={risk} className="input">
          <option value="">Any risk</option>
          <option value="overdue">Overdue</option>
          <option value="at_risk">At risk</option>
          <option value="ok">On track</option>
        </select>
        <select name="section" defaultValue={section} className="input">
          <option value="">All sections</option>
          {sections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        {stuck && <input type="hidden" name="stuck" value="1" />}
        <button className="btn sm:col-span-5 sm:w-fit">Filter</button>
      </form>

      <p className="mt-4 text-sm text-muted">{items.length} project{items.length === 1 ? "" : "s"}{stuck ? " · showing stuck only" : ""}</p>
      <div className="card mt-2 divide-y divide-line overflow-hidden">
        {items.length === 0 ? <p className="px-4 py-6 text-sm text-muted">No projects match.</p> : items.map((p) => <ProjectRow key={p.id} p={p} />)}
      </div>
    </>
  );
}
