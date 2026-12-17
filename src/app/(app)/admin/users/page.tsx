import { UserPlus } from "lucide-react";
import { listSections, listUsers } from "@/server/queries";
import { createUserAction, updateUserAction } from "@/app/actions";
import { ActionDialog } from "@/components/action-dialog";
import { FormSelect } from "@/components/form-select";
import { Banner, PageHeader, Tag } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ROLES, ROLE_LABELS } from "@/lib/permissions";

export default async function UsersAdmin({ searchParams }: PageProps<"/admin/users">) {
  const q = await searchParams;
  const [users, sections] = await Promise.all([listUsers(), listSections()]);
  const roleOptions = ROLES.map((r) => ({ value: r, label: ROLE_LABELS[r] }));
  const sectionOptions = [{ value: "", label: "No section" }, ...sections.map((s) => ({ value: String(s.id), label: s.name }))];

  return (
    <div className="max-w-6xl space-y-6">
      <PageHeader title="Users" description="There is no public sign-up. Create accounts here and give people their password. Section Heads and Executives must belong to a section.">
        <ActionDialog trigger={<><UserPlus /> New user</>} triggerVariant="default" triggerSize="default" title="Create a user" description="Share the initial password with them directly." action={createUserAction} submitLabel="Create user">
          <div className="space-y-2">
            <Label htmlFor="new-name">Full name</Label>
            <Input id="new-name" name="name" required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="new-email">Email</Label>
            <Input id="new-email" name="email" type="email" required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="new-password">Initial password</Label>
            <Input id="new-password" name="password" required minLength={8} autoComplete="off" placeholder="At least 8 characters" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="new-role">Role</Label>
              <FormSelect id="new-role" name="role" defaultValue="executive" options={roleOptions} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="new-section">Section</Label>
              <FormSelect id="new-section" name="sectionId" defaultValue="" placeholder="No section" options={sectionOptions} />
            </div>
          </div>
        </ActionDialog>
      </PageHeader>
      <Banner error={typeof q.error === "string" ? q.error : undefined} />

      <Card>
        <CardHeader>
          <CardTitle>People</CardTitle>
          <CardDescription>{users.length} account{users.length === 1 ? "" : "s"}. Leave the password blank to keep it unchanged.</CardDescription>
        </CardHeader>
        <CardContent className="px-0">
          <ul className="divide-y border-t">
            {users.map((u) => (
              <li key={u.id} className={`px-4 py-3 ${u.active ? "" : "bg-muted/40"}`}>
                <form action={updateUserAction} className="grid items-end gap-3 md:grid-cols-12">
                  <input type="hidden" name="userId" value={u.id} />
                  <div className="space-y-1 md:col-span-3">
                    <Input name="name" defaultValue={u.name} aria-label="Name" />
                    <p className="truncate text-xs text-muted-foreground">{u.email}</p>
                  </div>
                  <div className="md:col-span-2">
                    <FormSelect name="role" defaultValue={u.role} options={roleOptions} />
                  </div>
                  <div className="md:col-span-2">
                    <FormSelect name="sectionId" defaultValue={u.sectionId ? String(u.sectionId) : ""} placeholder="No section" options={sectionOptions} />
                  </div>
                  <div className="md:col-span-2">
                    <Input name="password" placeholder="New password" autoComplete="off" aria-label="New password" />
                  </div>
                  <div className="flex items-center gap-2 md:col-span-1">
                    <Checkbox id={`act-${u.id}`} name="active" defaultChecked={u.active} />
                    <Label htmlFor={`act-${u.id}`} className="font-normal">
                      Active
                    </Label>
                  </div>
                  <div className="flex items-center gap-2 md:col-span-2">
                    <Button type="submit" variant="outline" size="sm">
                      Save
                    </Button>
                    {!u.active && <Tag>Inactive</Tag>}
                  </div>
                </form>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
