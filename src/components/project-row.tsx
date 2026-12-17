import Link from "next/link";
import type { ProjectSummary } from "@/server/queries";
import { Progress } from "@/components/ui/progress";
import { RiskBadge, StatusPill, Tag, fmtDate } from "@/components/status";

export function ProjectRow({ p }: { p: ProjectSummary }) {
  const holder = p.activeStages[0];
  return (
    <Link href={`/projects/${p.id}`} className="block px-4 py-3 transition-colors hover:bg-muted/50">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-medium">
          {p.title}
          {p.edition && <span className="font-normal text-muted-foreground"> · {p.edition}</span>}
        </span>
        {p.status === "active" ? <RiskBadge risk={p.risk} /> : <StatusPill status={p.status} />}
        {p.blocked && <Tag tone="red">Blocked</Tag>}
        {p.roundsOver && <Tag tone="orange">Round limit</Tag>}
        {p.priority === "high" && <Tag tone="red">High priority</Tag>}
        <span className="ml-auto text-xs text-muted-foreground">{p.deadline ? `Due ${fmtDate(p.deadline)}` : "No handover date yet"}</span>
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-0.5 text-xs text-muted-foreground">
        <span>{p.sectionName ?? "No section yet"}</span>
        {p.ownerName && <span>Owner: {p.ownerName}</span>}
        {holder ? (
          <span className={holder.stuck ? "font-medium text-destructive" : ""}>
            With {holder.assignee ?? "unassigned"} · {holder.name} · {holder.ageDays}d{holder.stuck ? " (stuck)" : ""}
            {p.activeStages.length > 1 ? ` +${p.activeStages.length - 1} more` : ""}
          </span>
        ) : p.waitingDays !== null ? (
          <span>Waiting for Production acceptance · {p.waitingDays}d</span>
        ) : null}
      </div>
      <div className="mt-2 flex items-center gap-3">
        <Progress value={p.progress} className="w-40" />
        <span className="text-xs text-muted-foreground">{p.progress}%</span>
      </div>
    </Link>
  );
}
