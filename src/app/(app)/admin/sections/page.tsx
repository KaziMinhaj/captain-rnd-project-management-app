import { Trash2 } from "lucide-react";
import { listSections } from "@/server/queries";
import { createSectionAction, deleteSectionAction, updateSectionAction } from "@/app/actions";
import { ActionDialog } from "@/components/action-dialog";
import { Banner, PageHeader, Tag } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default async function SectionsAdmin({ searchParams }: PageProps<"/admin/sections">) {
  const q = await searchParams;
  const sections = await listSections();
  return (
    <div className="max-w-2xl space-y-6">
      <PageHeader title="Sections" description="A section can only be deleted when no person or project belongs to it. Otherwise, deactivate it." />
      <Banner error={typeof q.error === "string" ? q.error : undefined} />

      <Card>
        <CardHeader>
          <CardTitle>Add a section</CardTitle>
        </CardHeader>
        <CardContent>
          <form action={createSectionAction} className="flex gap-2">
            <Input name="name" required placeholder="New section name" aria-label="New section name" />
            <Button type="submit">Add</Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>All sections</CardTitle>
          <CardDescription>{sections.length} in total</CardDescription>
        </CardHeader>
        <CardContent className="px-0">
          <ul className="divide-y border-t">
            {sections.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-2 px-4 py-3">
                <form action={updateSectionAction} className="flex flex-1 flex-wrap items-center gap-3">
                  <input type="hidden" name="id" value={s.id} />
                  <Input name="name" defaultValue={s.name} required aria-label="Section name" className="min-w-48 flex-1" />
                  <div className="flex items-center gap-2">
                    <Checkbox id={`active-${s.id}`} name="active" defaultChecked={s.active} />
                    <Label htmlFor={`active-${s.id}`} className="font-normal">
                      Active
                    </Label>
                  </div>
                  <Button type="submit" variant="outline" size="sm">
                    Save
                  </Button>
                </form>
                <ActionDialog trigger={<><Trash2 /> Delete</>} triggerVariant="ghost" title={`Delete “${s.name}”?`} description="This cannot be undone. It only works if no person or project uses the section." action={deleteSectionAction} submitLabel="Delete section" submitVariant="destructive">
                  <input type="hidden" name="id" value={s.id} />
                </ActionDialog>
                {!s.active && <Tag>Inactive</Tag>}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
