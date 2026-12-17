import Link from "next/link";
import type { ProjectSummary } from "@/server/queries";
import { ProgressBar, RiskBadge, StatusPill, fmtDate } from "./ui";

export function ProjectRow({ p }: { p: ProjectSummary }) {
  const holder = p.activeStages[0];
  return (
    <Link href={`/projects/${p.id}`} className="block px-4 py-3 hover:bg-stone-50">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-medium">{p.title}</span>
        {p.status === "active" ? <RiskBadge risk={p.risk} /> : <StatusPill status={p.status} />}
        {p.blocked && <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-800 ring-1 ring-inset ring-red-200">Blocked</span>}
        {p.roundsOver && <span className="rounded-full bg-orange-50 px-2 py-0.5 text-xs font-medium text-orange-800 ring-1 ring-inset ring-orange-200">Round limit</span>}
        {p.priority === "high" && <span className="text-xs font-medium text-red-700">High priority</span>}
        <span className="ml-auto text-xs text-muted">Due {fmtDate(p.deadline)}</span>
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-4 text-xs text-muted">
        <span>{p.sectionName}</span>
        {p.ownerName && <span>Owner: {p.ownerName}</span>}
        {holder ? (
          <span className={holder.stuck ? "font-medium text-red-700" : ""}>
            With {holder.assignee ?? "unassigned"} · {holder.name} · {holder.ageDays}d{holder.stuck ? " (stuck)" : ""}
            {p.activeStages.length > 1 ? ` +${p.activeStages.length - 1} more` : ""}
          </span>
        ) : p.waitingDays !== null ? (
          <span>Waiting for Production acceptance · {p.waitingDays}d</span>
        ) : null}
      </div>
      <div className="mt-2 flex items-center gap-2">
        <div className="w-40"><ProgressBar value={p.progress} /></div>
        <span className="text-xs text-muted">{p.progress}%</span>
      </div>
    </Link>
  );
}
