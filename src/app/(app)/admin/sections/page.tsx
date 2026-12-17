import { listSections } from "@/server/queries";
import { createSectionAction, deleteSectionAction, updateSectionAction } from "@/app/actions";
import { Banner } from "@/components/ui";

export default async function SectionsAdmin({ searchParams }: PageProps<"/admin/sections">) {
  const q = await searchParams;
  const sections = await listSections();
  return (
    <div className="max-w-2xl">
      <h1 className="text-3xl font-semibold">Sections</h1>
      <p className="mt-1 text-sm text-muted">A section can only be deleted when no person or project belongs to it. Otherwise, deactivate it.</p>
      <div className="mt-5" />
      <Banner error={typeof q.error === "string" ? q.error : undefined} />

      <form action={createSectionAction} className="card mb-4 flex gap-2 p-3">
        <input name="name" required placeholder="New section name" className="input" />
        <button className="btn">Add</button>
      </form>

      <ul className="card divide-y divide-line overflow-hidden">
        {sections.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center gap-2 p-3">
            <form action={updateSectionAction} className="flex flex-1 flex-wrap items-center gap-2">
              <input type="hidden" name="id" value={s.id} />
              <input name="name" defaultValue={s.name} required className="input min-w-48 flex-1" />
              <label className="flex items-center gap-1 text-sm"><input type="checkbox" name="active" defaultChecked={s.active} /> Active</label>
              <button className="btn-ghost">Save</button>
            </form>
            <form action={deleteSectionAction}>
              <input type="hidden" name="id" value={s.id} />
              <button className="btn-danger">Delete</button>
            </form>
          </li>
        ))}
      </ul>
    </div>
  );
}
