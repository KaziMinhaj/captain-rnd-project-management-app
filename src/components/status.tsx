import { AlertCircle, TriangleAlert } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { Risk } from "@/lib/workflow";

export function Banner({ error, warn }: { error?: string; warn?: string }) {
  if (!error && !warn) return null;
  return (
    <Alert variant={error ? "destructive" : "default"} className="mb-6">
      {error ? <AlertCircle /> : <TriangleAlert />}
      <AlertDescription>{error ?? warn}</AlertDescription>
    </Alert>
  );
}

export function PageHeader({ title, description, children }: { title: string; description?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="max-w-3xl text-sm text-muted-foreground">{description}</p>}
      </div>
      {children && <div className="flex items-center gap-2">{children}</div>}
    </div>
  );
}

const tone = {
  green: "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300",
  amber: "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-300",
  red: "border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300",
  blue: "border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-900 dark:bg-sky-950 dark:text-sky-300",
  violet: "border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-900 dark:bg-violet-950 dark:text-violet-300",
  orange: "border-orange-200 bg-orange-50 text-orange-700 dark:border-orange-900 dark:bg-orange-950 dark:text-orange-300",
  teal: "border-teal-200 bg-teal-50 text-teal-700 dark:border-teal-900 dark:bg-teal-950 dark:text-teal-300",
  pink: "border-pink-200 bg-pink-50 text-pink-700 dark:border-pink-900 dark:bg-pink-950 dark:text-pink-300",
  indigo: "border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-900 dark:bg-indigo-950 dark:text-indigo-300",
  grey: "",
} as const;
export type Tone = keyof typeof tone;

export function Tag({ tone: t = "grey", children, className }: { tone?: Tone; children: React.ReactNode; className?: string }) {
  return (
    <Badge variant={t === "grey" ? "secondary" : "outline"} className={cn(tone[t], className)}>
      {children}
    </Badge>
  );
}

const riskMap: Record<Risk, [string, Tone]> = { ok: ["On track", "green"], at_risk: ["At risk", "amber"], overdue: ["Overdue", "red"] };
export function RiskBadge({ risk }: { risk: Risk }) {
  const [text, t] = riskMap[risk];
  return <Tag tone={t}>{text}</Tag>;
}

const statusMap: Record<string, [string, Tone]> = {
  not_started: ["Not started", "grey"],
  ready: ["Ready to start", "blue"],
  in_progress: ["In progress", "blue"],
  blocked: ["Blocked", "red"],
  done: ["Done", "green"],
  approved: ["Approved", "green"],
  skipped: ["Skipped", "grey"],
  active: ["Active", "blue"],
  awaiting_acceptance: ["Awaiting acceptance", "violet"],
  completed: ["Completed", "green"],
};
const trackMap: Record<string, [string, Tone]> = { common: ["Shared track", "indigo"], text: ["Text track", "teal"], design: ["Design track", "pink"] };
/** Which track a step belongs to, each in its own colour. */
export function TrackTag({ track, className }: { track: string; className?: string }) {
  const [text, t] = trackMap[track] ?? [track, "grey" as Tone];
  return (
    <Tag tone={t} className={className}>
      {text}
    </Tag>
  );
}

export function StatusPill({ status }: { status: string }) {
  const [text, t] = statusMap[status] ?? [status, "grey" as Tone];
  return <Tag tone={t}>{text}</Tag>;
}

export const fmtDate = (iso: string | null | undefined) =>
  iso ? new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "—";
export const fmtDateTime = (d: Date) => d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
