import { redirect } from "next/navigation";
import { requireUser } from "@/server/session";
import { listFlows, listSections, listUsers } from "@/server/queries";
import { canCreateProject } from "@/lib/permissions";
import { createProjectAction } from "@/app/actions";
import { Banner, PageHeader } from "@/components/status";
import { FormSelect } from "@/components/form-select";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export default async function NewProject({ searchParams }: PageProps<"/projects/new">) {
  const u = await requireUser();
  if (!canCreateProject(u)) redirect("/");
  const q = await searchParams;
  const [sections, users, flows] = await Promise.all([listSections(), listUsers(), listFlows()]);
  const defaultFlow = flows.find((f) => f.isDefault) ?? flows[0];
  const mySection = u.role === "section_head" ? u.sectionId : null;
  const owners = users.filter((x) => x.active && x.role !== "production_manager");
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="max-w-2xl">
      <PageHeader title="New project" description="Enter the date the finished book must be handed over to Production. Every stage gets a deadline worked out backwards from it using the standard durations." />
      <Banner error={typeof q.error === "string" ? q.error : undefined} />
      <Card>
        <CardHeader>
          <CardTitle>Project details</CardTitle>
          <CardDescription>You can change owners and dates later.</CardDescription>
        </CardHeader>
        <CardContent>
          <form action={createProjectAction} className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="title">Title</Label>
              <Input id="title" name="title" required placeholder="e.g. Class 9 Higher Math, 2027 edition" />
            </div>
            <div className="grid gap-5 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="type">Type</Label>
                <Input id="type" name="type" list="types" defaultValue="New book" />
                <datalist id="types">
                  <option>New book</option>
                  <option>Revised edition</option>
                  <option>Reprint</option>
                </datalist>
              </div>
              <div className="space-y-2">
                <Label htmlFor="priority">Priority</Label>
                <FormSelect id="priority" name="priority" defaultValue="normal" options={[{ value: "low", label: "Low" }, { value: "normal", label: "Normal" }, { value: "high", label: "High" }]} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="sectionId">Section</Label>
                <FormSelect id="sectionId" name="sectionId" required defaultValue={mySection ? String(mySection) : ""} placeholder="Choose a section" options={sections.filter((s) => s.active && (!mySection || s.id === mySection)).map((s) => ({ value: String(s.id), label: s.name }))} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="ownerId">Responsible person</Label>
                <FormSelect id="ownerId" name="ownerId" defaultValue="" placeholder="Not assigned yet" options={[{ value: "", label: "Not assigned yet" }, ...owners.map((o) => ({ value: o.id, label: o.name }))]} />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="flowId">Flow</Label>
              <FormSelect id="flowId" name="flowId" required defaultValue={defaultFlow ? String(defaultFlow.id) : ""} placeholder="Choose a flow" options={flows.map((f) => ({ value: String(f.id), label: `${f.name} (${f.stageCount} steps)` }))} />
              <p className="text-xs text-muted-foreground">The project will follow the steps of this flow.</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="deadline">Final handover date</Label>
              <Input id="deadline" name="deadline" type="date" required min={today} className="sm:w-56" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="description">Notes</Label>
              <Textarea id="description" name="description" rows={3} />
            </div>
            <Button type="submit">Create project</Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
