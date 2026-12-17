import { getAuth } from "@/lib/auth";
import { ready } from "@/server/bootstrap";

async function handle(req: Request) {
  await ready();
  const auth = await getAuth();
  return auth.handler(req);
}
export { handle as GET, handle as POST };
