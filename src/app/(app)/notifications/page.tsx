import Link from "next/link";
import { requireUser } from "@/server/session";
import { listNotifications } from "@/server/queries";
import { markNotificationsReadAction } from "@/app/actions";
import { PageHeader, fmtDateTime } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export default async function Notifications() {
  const u = await requireUser();
  const items = await listNotifications(u.id);
  const unread = items.filter((n) => !n.read).length;
  return (
    <div className="max-w-2xl space-y-6">
      <PageHeader title="Notifications" description={unread ? `${unread} unread` : "You are all caught up."}>
        {unread > 0 && (
          <form action={markNotificationsReadAction}>
            <Button type="submit" variant="outline" size="sm">
              Mark all read
            </Button>
          </form>
        )}
      </PageHeader>
      <Card>
        <CardContent className="px-0">
          <div className="divide-y">
            {items.length === 0 && <p className="px-4 py-8 text-center text-sm text-muted-foreground">No notifications yet.</p>}
            {items.map((n) => (
              <div key={n.id} className={`flex gap-3 px-4 py-3 text-sm ${n.read ? "" : "bg-muted/50"}`}>
                <span className={`mt-1.5 size-2 shrink-0 rounded-full ${n.read ? "bg-transparent" : "bg-primary"}`} />
                <div>
                  {n.projectId ? (
                    <Link href={`/projects/${n.projectId}`} className="hover:underline">
                      {n.message}
                    </Link>
                  ) : (
                    n.message
                  )}
                  <p className="text-xs text-muted-foreground">{fmtDateTime(n.createdAt)}</p>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
