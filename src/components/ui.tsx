import type { Risk } from "@/lib/workflow";

export function Banner({ error, warn }: { error?: string; warn?: string }) {
  if (!error && !warn) return null;
  return (
    <p
      role={error ? "alert" : "status"}
      className={`mb-4 rounded-lg border px-4 py-2.5 text-sm ${error ? "border-red-200 bg-red-50 text-red-800" : "border-amber-200 bg-amber-50 text-amber-900"}`}
    >
      {error ?? warn}
    </p>
  );
}

const riskStyle: Record<Risk, string> = {
  ok: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  at_risk: "bg-amber-50 text-amber-900 ring-amber-300",
  overdue: "bg-red-50 text-red-800 ring-red-200",
};
const riskText: Record<Risk, string> = { ok: "On track", at_risk: "At risk", overdue: "Overdue" };

export function RiskBadge({ risk }: { risk: Risk }) {
  return <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${riskStyle[risk]}`}>{riskText[risk]}</span>;
}

const pill = "inline-block rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset";
export function StatusPill({ status }: { status: string }) {
  const map: Record<string, [string, string]> = {
    not_started: ["Not started", "bg-stone-100 text-stone-600 ring-stone-200"],
    in_progress: ["In progress", "bg-sky-50 text-sky-800 ring-sky-200"],
    blocked: ["Blocked", "bg-red-50 text-red-800 ring-red-200"],
    done: ["Done", "bg-emerald-50 text-emerald-800 ring-emerald-200"],
    approved: ["Approved", "bg-emerald-50 text-emerald-800 ring-emerald-200"],
    skipped: ["Skipped", "bg-stone-100 text-stone-500 ring-stone-200"],
    active: ["Active", "bg-sky-50 text-sky-800 ring-sky-200"],
    awaiting_acceptance: ["Awaiting acceptance", "bg-violet-50 text-violet-800 ring-violet-200"],
    completed: ["Completed", "bg-emerald-50 text-emerald-800 ring-emerald-200"],
  };
  const [text, cls] = map[status] ?? [status, "bg-stone-100 text-stone-600 ring-stone-200"];
  return <span className={`${pill} ${cls}`}>{text}</span>;
}

export function ProgressBar({ value }: { value: number }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-stone-200" role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-full bg-accent" style={{ width: `${value}%` }} />
    </div>
  );
}

export const fmtDate = (iso: string | null | undefined) =>
  iso ? new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "—";
export const fmtDateTime = (d: Date) =>
  d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
