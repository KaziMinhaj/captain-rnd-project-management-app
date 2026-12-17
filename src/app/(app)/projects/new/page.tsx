import { redirect } from "next/navigation";
import { requireUser } from "@/server/session";
import { listSections, listUsers } from "@/server/queries";
import { canCreateProject } from "@/lib/permissions";
import { createProjectAction } from "@/app/actions";
import { Banner } from "@/components/ui";

export default async function NewProject({ searchParams }: PageProps<"/projects/new">) {
  const u = await requireUser();
  if (!canCreateProject(u)) redirect("/");
  const q = await searchParams;
  const [sections, users] = await Promise.all([listSections(), listUsers()]);
  const mySection = u.role === "section_head" ? u.sectionId : null;
  const owners = users.filter((x) => x.active && x.role !== "production_manager");
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="max-w-2xl">
      <h1 className="text-3xl font-semibold">New project</h1>
      <p className="mt-1 text-sm text-muted">
        Enter the date the finished book must be handed over to Production. Every stage gets a deadline worked out backwards from it using the
        standard durations.
      </p>
      <div className="mt-5" />
      <Banner error={typeof q.error === "string" ? q.error : undefined} />
      <form action={createProjectAction} className="card space-y-4 p-5">
        <div>
          <label className="label" htmlFor="title">Title</label>
          <input id="title" name="title" required className="input" placeholder="e.g. Class 9 Higher Math, 2027 edition" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="type">Type</label>
            <input id="type" name="type" list="types" defaultValue="New book" className="input" />
            <datalist id="types"><option>New book</option><option>Revised edition</option><option>Reprint</option></datalist>
          </div>
          <div>
            <label className="label" htmlFor="priority">Priority</label>
            <select id="priority" name="priority" defaultValue="normal" className="input">
              <option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option>
            </select>
          </div>
          <div>
            <label className="label" htmlFor="sectionId">Section</label>
            <select id="sectionId" name="sectionId" required defaultValue={mySection ?? ""} className="input">
              <option value="" disabled>Choose a section</option>
              {sections.filter((s) => s.active && (!mySection || s.id === mySection)).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="ownerId">Responsible person</label>
            <select id="ownerId" name="ownerId" defaultValue="" className="input">
              <option value="">Not assigned yet</option>
              {owners.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          </div>
        </div>
        <div>
          <label className="label" htmlFor="deadline">Final handover date</label>
          <input id="deadline" name="deadline" type="date" required min={today} className="input sm:w-56" />
        </div>
        <div>
          <label className="label" htmlFor="description">Notes</label>
          <textarea id="description" name="description" rows={3} className="input" />
        </div>
        <button className="btn">Create project</button>
      </form>
    </div>
  );
}
