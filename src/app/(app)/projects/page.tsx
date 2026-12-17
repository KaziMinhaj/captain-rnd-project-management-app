import Link from "next/link";
import { requireUser } from "@/server/session";
import { listProjects, listSections } from "@/server/queries";
import { ProjectRow } from "@/components/project-row";
import { PageHeader } from "@/components/status";
import { FormSelect } from "@/components/form-select";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { canCreateProject } from "@/lib/permissions";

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
    <div className="space-y-6">
      <PageHeader title={u.role === "production_manager" ? "Handovers" : "Projects"} description={`${items.length} project${items.length === 1 ? "" : "s"}${stuck ? " · showing stuck only" : ""}`}>
        {canCreateProject(u) && (
          <Link href="/projects/new" className={buttonVariants()}>
            New project
          </Link>
        )}
      </PageHeader>

      <Card size="sm">
        <CardContent>
          <form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr_auto]">
            <Input name="q" defaultValue={one("q")} placeholder="Search by title" />
            <FormSelect name="status" defaultValue={status} placeholder="Any status" options={[{ value: "", label: "Any status" }, { value: "active", label: "Active" }, { value: "awaiting_acceptance", label: "Awaiting acceptance" }, { value: "completed", label: "Completed" }]} />
            <FormSelect name="risk" defaultValue={risk} placeholder="Any risk" options={[{ value: "", label: "Any risk" }, { value: "overdue", label: "Overdue" }, { value: "at_risk", label: "At risk" }, { value: "ok", label: "On track" }]} />
            <FormSelect name="section" defaultValue={section} placeholder="All sections" options={[{ value: "", label: "All sections" }, ...sections.map((s) => ({ value: String(s.id), label: s.name }))]} />
            {stuck && <input type="hidden" name="stuck" value="1" />}
            <Button type="submit">Filter</Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="px-0">
          <div className="divide-y">
            {items.length === 0 ? <p className="px-4 py-8 text-center text-sm text-muted-foreground">No projects match.</p> : items.map((p) => <ProjectRow key={p.id} p={p} />)}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
