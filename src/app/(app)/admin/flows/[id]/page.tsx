import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireUser } from "@/server/session";
import { getFlow } from "@/server/queries";
import { FlowEditorLoader } from "@/components/flow-editor-loader";
import { Banner, PageHeader } from "@/components/status";
import { Button } from "@/components/ui/button";

export default async function FlowPage({ params, searchParams }: PageProps<"/admin/flows/[id]">) {
  const u = await requireUser();
  if (u.role !== "admin") notFound();
  const { id } = await params;
  const q = await searchParams;
  const data = await getFlow(Number(id));
  if (!data) notFound();
  return (
    <div className="max-w-7xl space-y-4">
      <PageHeader title={data.flow.name} description={<>Draw the steps and connect them with arrows. Changes apply to <b>new projects</b> only; running projects keep the steps they started with.</>}>
        <Button variant="outline" nativeButton={false} render={<Link href="/admin/flows" />}>
          <ArrowLeft /> All flows
        </Button>
      </PageHeader>
      <Banner error={typeof q.error === "string" ? q.error : undefined} />
      <FlowEditorLoader flowId={data.flow.id} stages={data.stages} />
    </div>
  );
}
