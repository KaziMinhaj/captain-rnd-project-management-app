import Link from "next/link";
import { requireUser } from "@/server/session";
import { listNotifications } from "@/server/queries";
import { markNotificationsReadAction } from "@/app/actions";
import { fmtDateTime } from "@/components/ui";

export default async function Notifications() {
  const u = await requireUser();
  const items = await listNotifications(u.id);
  const unread = items.filter((n) => !n.read).length;
  return (
    <div className="max-w-2xl">
      <div className="flex items-end justify-between">
        <h1 className="text-3xl font-semibold">Notifications</h1>
        {unread > 0 && (
          <form action={markNotificationsReadAction}><button className="btn-ghost">Mark all read</button></form>
        )}
      </div>
      <div className="card mt-5 divide-y divide-line overflow-hidden">
        {items.length === 0 && <p className="px-4 py-6 text-sm text-muted">You are all caught up.</p>}
        {items.map((n) => (
          <div key={n.id} className={`px-4 py-3 text-sm ${n.read ? "" : "bg-accent-soft"}`}>
            {n.projectId ? <Link href={`/projects/${n.projectId}`} className="hover:underline">{n.message}</Link> : n.message}
            <p className="text-xs text-muted">{fmtDateTime(n.createdAt)}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
