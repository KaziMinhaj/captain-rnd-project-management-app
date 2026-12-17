import Link from "next/link";
import { Copy, Pencil, Plus, Star, Trash2, Workflow } from "lucide-react";
import { requireUser } from "@/server/session";
import { getStuckDays, listFlows } from "@/server/queries";
import { createFlowAction, deleteFlowAction, renameFlowAction, setDefaultFlowAction, updateSettingsAction } from "@/app/actions";
import { notFound } from "next/navigation";
import { ActionDialog } from "@/components/action-dialog";
import { FormSelect } from "@/components/form-select";
import { Banner, PageHeader, Tag } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default async function Flows({ searchParams }: PageProps<"/admin/flows">) {
  const u = await requireUser();
  if (u.role !== "admin") notFound();
  const q = await searchParams;
  const [flows, stuck] = await Promise.all([listFlows(), getStuckDays()]);
  const def = flows.find((f) => f.isDefault);
  const copyOptions = flows.map((f) => ({ value: String(f.id), label: f.name }));

  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader title="Flows" description="A flow is the set of steps a book project goes through. Choose one when creating a project.">
        <ActionDialog trigger={<><Plus /> New flow</>} triggerVariant="default" triggerSize="default" title="New flow" description="Start from a blank flow or copy an existing one, then draw it." action={createFlowAction} submitLabel="Create and open">
          <div className="space-y-2">
            <Label htmlFor="nf-name">Name</Label>
            <Input id="nf-name" name="name" required placeholder="e.g. Reprint flow" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="nf-desc">Description</Label>
            <Input id="nf-desc" name="description" placeholder="Optional" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="nf-copy">Start from</Label>
            <FormSelect id="nf-copy" name="copyFrom" defaultValue={def ? String(def.id) : ""} options={[{ value: "", label: "Blank flow" }, ...copyOptions]} />
          </div>
        </ActionDialog>
      </PageHeader>
      <Banner error={typeof q.error === "string" ? q.error : undefined} />

      <div className="grid gap-4 sm:grid-cols-2">
        {flows.map((f) => (
          <Card key={f.id}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Workflow className="size-4 text-muted-foreground" /> {f.name}
                {f.isDefault && <Tag tone="blue">Default</Tag>}
              </CardTitle>
              <CardDescription>{f.description || "No description"}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-sm text-muted-foreground">
                {f.stageCount} steps · {f.projectCount} project{f.projectCount === 1 ? "" : "s"}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" nativeButton={false} render={<Link href={`/admin/flows/${f.id}`} />}>
                  Open editor
                </Button>
                <ActionDialog trigger={<><Copy /> Duplicate</>} triggerVariant="outline" triggerSize="sm" title="Duplicate flow" description={`Copy "${f.name}" under a new name.`} action={createFlowAction} submitLabel="Duplicate">
                  <input type="hidden" name="copyFrom" value={f.id} />
                  <div className="space-y-2">
                    <Label htmlFor={`dup-${f.id}`}>New name</Label>
                    <Input id={`dup-${f.id}`} name="name" required defaultValue={`${f.name} copy`} />
                  </div>
                </ActionDialog>
                <ActionDialog trigger={<><Pencil /> Rename</>} triggerVariant="outline" triggerSize="sm" title="Rename flow" action={renameFlowAction} submitLabel="Save">
                  <input type="hidden" name="id" value={f.id} />
                  <div className="space-y-2">
                    <Label htmlFor={`rn-${f.id}`}>Name</Label>
                    <Input id={`rn-${f.id}`} name="name" required defaultValue={f.name} />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor={`rd-${f.id}`}>Description</Label>
                    <Input id={`rd-${f.id}`} name="description" defaultValue={f.description} />
                  </div>
                </ActionDialog>
                {!f.isDefault && (
                  <form action={setDefaultFlowAction}>
                    <input type="hidden" name="id" value={f.id} />
                    <Button size="sm" variant="outline" type="submit">
                      <Star /> Make default
                    </Button>
                  </form>
                )}
                {!f.isDefault && f.projectCount === 0 && (
                  <ActionDialog trigger={<><Trash2 /> Delete</>} triggerVariant="outline" triggerSize="sm" title="Delete flow" description={`Delete "${f.name}"? This cannot be undone.`} action={deleteFlowAction} submitLabel="Delete" submitVariant="destructive">
                    <input type="hidden" name="id" value={f.id} />
                  </ActionDialog>
                )}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Stuck threshold</CardTitle>
          <CardDescription>A stage is marked “stuck” when it has been with the same person this long.</CardDescription>
        </CardHeader>
        <CardContent>
          <form action={updateSettingsAction} className="flex items-end gap-3">
            <div className="space-y-2">
              <Label htmlFor="stuckDays">Days</Label>
              <Input id="stuckDays" name="stuckDays" type="number" min={1} defaultValue={stuck} className="w-28" />
            </div>
            <Button type="submit">Save</Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
