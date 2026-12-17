import { listSections, listUsers } from "@/server/queries";
import { createUserAction, updateUserAction } from "@/app/actions";
import { Banner } from "@/components/ui";
import { ROLES, ROLE_LABELS } from "@/lib/permissions";

export default async function UsersAdmin({ searchParams }: PageProps<"/admin/users">) {
  const q = await searchParams;
  const [users, sections] = await Promise.all([listUsers(), listSections()]);
  const roleOptions = ROLES.map((r) => ({ r, label: ROLE_LABELS[r] }));

  return (
    <div className="max-w-5xl">
      <h1 className="text-3xl font-semibold">Users</h1>
      <p className="mt-1 text-sm text-muted">There is no public sign-up. Create accounts here and give people their password. Section Heads and Executives must belong to a section.</p>
      <div className="mt-5" />
      <Banner error={typeof q.error === "string" ? q.error : undefined} />

      <form action={createUserAction} className="card mb-6 grid gap-3 p-4 sm:grid-cols-6">
        <input name="name" required placeholder="Full name" className="input sm:col-span-2" />
        <input name="email" type="email" required placeholder="Email" className="input sm:col-span-2" />
        <input name="password" type="text" required minLength={8} placeholder="Initial password (min 8)" autoComplete="off" className="input sm:col-span-2" />
        <select name="role" defaultValue="executive" className="input sm:col-span-2">
          {roleOptions.map((o) => <option key={o.r} value={o.r}>{o.label}</option>)}
        </select>
        <select name="sectionId" defaultValue="" className="input sm:col-span-2">
          <option value="">No section</option>
          {sections.filter((s) => s.active).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <button className="btn sm:col-span-2">Create user</button>
      </form>

      <ul className="card divide-y divide-line overflow-hidden">
        {users.map((u) => (
          <li key={u.id} className={`p-3 ${u.active ? "" : "bg-stone-50 opacity-70"}`}>
            <form action={updateUserAction} className="grid items-center gap-2 sm:grid-cols-12">
              <input type="hidden" name="userId" value={u.id} />
              <div className="sm:col-span-3">
                <input name="name" defaultValue={u.name} className="input py-1" />
                <p className="mt-0.5 truncate text-xs text-muted">{u.email}</p>
              </div>
              <select name="role" defaultValue={u.role} className="input py-1 sm:col-span-2">
                {roleOptions.map((o) => <option key={o.r} value={o.r}>{o.label}</option>)}
              </select>
              <select name="sectionId" defaultValue={u.sectionId ?? ""} className="input py-1 sm:col-span-2">
                <option value="">No section</option>
                {sections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <input name="password" type="text" placeholder="New password (optional)" autoComplete="off" className="input py-1 sm:col-span-2" />
              <label className="flex items-center gap-1 text-sm sm:col-span-1"><input type="checkbox" name="active" defaultChecked={u.active} /> Active</label>
              <button className="btn-ghost sm:col-span-2">Save</button>
            </form>
          </li>
        ))}
      </ul>
    </div>
  );
}
